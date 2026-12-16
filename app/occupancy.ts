import Papa from "papaparse";

export const sightings = [
  "Present",
  "Temporarily away",
  "Empty",
  "Blocked",
  "Unsure",
] as const;
export const methods = ["Lot walk", "Camera", "Both"] as const;
export type Check = {
  space: number;
  observed: (typeof sightings)[number];
  method: (typeof methods)[number];
  plate: string;
  note: string;
  approved: boolean;
  at: string;
  actor: string;
};
export type Bay = {
  space: number;
  row: number;
  occupied: boolean;
  name: string;
  truck: string;
  trailer: string;
  stay: string;
  start: string;
  end: string;
  flags: string[];
};
export type Packet = {
  format: "gt-occupancy-1";
  fictional: boolean;
  opened: string;
  bays: Bay[];
  checks: Check[];
};
export const normalize = (x: string) =>
  x.toUpperCase().replace(/[^A-Z0-9]/g, "");
function inventory(bays: Bay[]) {
  if (bays.length !== 130 || bays.some((b, i) => b.space !== i + 1))
    throw Error(
      "Expected each space from 1 to 130 exactly once. Check missing or duplicate spaces.",
    );
}
function make(bays: Bay[], fictional: boolean): Packet {
  bays.sort((a, b) => a.space - b.space);
  inventory(bays);
  return {
    format: "gt-occupancy-1",
    fictional,
    opened: new Date().toISOString(),
    bays,
    checks: [],
  };
}
export function sample() {
  return make(
    Array.from({ length: 130 }, (_, i) => {
      const space = i + 1,
        occupied = [2, 5, 12, 25, 34, 58, 62, 81, 93, 105, 117, 125].includes(
          space,
        );
      return {
        space,
        row: space + 6,
        occupied,
        name: occupied ? "Demo Freight " + space : "",
        truck: occupied ? "TEST" + space : "",
        trailer: occupied ? "BOX" + space : "",
        stay: occupied && space !== 5 ? "EXAMPLE-" + space : "",
        start: occupied ? "12/01/2026" : "",
        end: "",
        flags:
          space === 5
            ? ["Missing stay ID"]
            : space === 12
              ? ["Register lists space 14"]
              : [],
      };
    }),
    true,
  );
}
export function parseSnapshot(text: string) {
  const parsed = Papa.parse<string[]>(text, {
    delimiter: ",",
    skipEmptyLines: false,
  });
  const rows = parsed.data;
  if (
    parsed.errors.length ||
    !rows[5] ||
    !Object.entries({
      1: "Spot Number",
      2: "Status",
      3: "Customer Name",
      5: "Truck License Plate",
      6: "Trailer License Plate",
      7: "Check-in Date",
      8: "Check-out Date",
      15: "Stay ID",
      26: "Stay ID",
      27: "Spot Number",
    }).every(([i, h]) => rows[5][+i]?.trim() === h)
  )
    throw Error("Open a Parking Spots CSV with the original headers on row 6.");
  const register = new Map<string, string[][]>();
  const bays: Bay[] = [];
  rows.slice(6).forEach((raw, index) => {
    const r = raw.map((v) => v.trim());
    if (r[26] && r[27])
      register.set(r[26], [...(register.get(r[26]) || []), r]);
    if (!r[1]) return;
    if (!/^\d+$/.test(r[1]) || !["Occupied", "Available"].includes(r[2]))
      throw Error("Check space number or status on row " + (index + 7) + ".");
    const occupied = r[2] === "Occupied";
    bays.push({
      space: Number(r[1]),
      row: index + 7,
      occupied,
      name: r[3] || "",
      truck: r[5] || "",
      trailer: r[6] || "",
      stay: r[15] || "",
      start: r[7] || "",
      end: r[8] || "",
      flags: [],
    });
  });
  for (const b of bays) {
    if (!b.occupied) {
      if (b.stay || b.name || b.truck || b.trailer)
        b.flags.push("Available with prior stay details");
      continue;
    }
    const match = register.get(b.stay) || [];
    if (!b.stay) b.flags.push("Missing stay ID");
    else if (match.length !== 1)
      b.flags.push(
        match.length ? "Repeated register ID" : "No matching register ID",
      );
    else {
      const row = match[0];
      if (row[27] !== String(b.space))
        b.flags.push("Register lists space " + row[27]);
      if (row[28] && b.name && row[28].toLowerCase() !== b.name.toLowerCase())
        b.flags.push("Customer name differs from register");
      if (
        (row[30] && b.truck && normalize(row[30]) !== normalize(b.truck)) ||
        (row[31] && b.trailer && normalize(row[31]) !== normalize(b.trailer))
      )
        b.flags.push("Vehicle differs from register");
      if (
        (row[32] && b.start && row[32] !== b.start) ||
        (row[33] && b.end && row[33] !== b.end)
      )
        b.flags.push("Dates differ from register");
    }
    if (
      b.stay &&
      bays.some(
        (other) => other !== b && other.occupied && other.stay === b.stay,
      )
    )
      b.flags.push("Stay ID in multiple occupied spaces");
    if (!b.truck && !b.trailer) b.flags.push("No plate on file");
    if (!b.start) b.flags.push("Missing arrival");
  }
  return make(bays, false);
}
export function concerns(b: Bay, c: Pick<Check, "observed" | "plate">) {
  const issues = b.flags.slice();
  if (c.observed === "Blocked" || c.observed === "Unsure")
    issues.push("Needs follow-up");
  else if (b.occupied !== ["Present", "Temporarily away"].includes(c.observed))
    issues.push("Occupancy differs");
  if (
    c.observed === "Present" &&
    c.plate &&
    ![b.truck, b.trailer].some((p) => normalize(p) === normalize(c.plate))
  )
    issues.push("Plate differs");
  return issues;
}
export function validDecision(b: Bay, c: Check) {
  if (
    !methods.includes(c.method) ||
    !sightings.includes(c.observed) ||
    c.space !== b.space
  )
    return false;
  if (c.plate && (c.observed !== "Present" || !normalize(c.plate)))
    return false;
  if (!c.approved) return !!c.note.trim();
  return (
    c.observed !== "Unsure" &&
    c.observed !== "Blocked" &&
    (c.observed !== "Temporarily away" || b.occupied) &&
    (!concerns(b, c).length || !!c.note.trim())
  );
}
export function resume(text: string): Packet {
  const bad = "Invalid review file. Open a saved GT occupancy review.";
  try {
    const p: Packet = JSON.parse(text);
    if (
      p.format !== "gt-occupancy-1" ||
      typeof p.fictional !== "boolean" ||
      !Number.isFinite(Date.parse(p.opened)) ||
      !Array.isArray(p.checks) ||
      !Array.isArray(p.bays)
    )
      throw Error();
    inventory(p.bays);
    const str = (x: unknown) => typeof x === "string" && x.length <= 500;
    for (const b of p.bays) {
      if (
        !Number.isInteger(b.row) ||
        typeof b.occupied !== "boolean" ||
        ![b.name, b.truck, b.trailer, b.stay, b.start, b.end].every(str) ||
        !Array.isArray(b.flags) ||
        !b.flags.every(str)
      )
        throw Error();
    }
    for (const c of p.checks) {
      if (
        !Number.isInteger(c.space) ||
        ![c.plate, c.note, c.actor, c.at].every(str) ||
        !Number.isFinite(Date.parse(c.at)) ||
        typeof c.approved !== "boolean" ||
        !validDecision(p.bays[c.space - 1], c)
      )
        throw Error();
    }
    return p;
  } catch {
    throw Error(bad);
  }
}
