import Papa from "papaparse";

const kinds = [
  "Customer",
  "Stay",
  "Reservation",
  "Snapshot",
  "Monthly",
  "Payment",
] as const;
type Kind = (typeof kinds)[number];
const empty = {
  name: "",
  company: "",
  phone: "",
  email: "",
  truck: "",
  trailer: "",
  ref: "",
  space: "",
  start: "",
  end: "",
  amount: "",
  method: "",
  staff: "",
  status: "",
  prior: "",
  paid: "",
};
export type SourceRow = typeof empty & { key: string; kind: Kind; row: number };
export type Choice = "Primary" | "Linked" | "Matched" | "Duplicate" | "Held";
export type Decision = {
  key: string;
  choice: Choice;
  target: string;
  reason: string;
  actor: string;
  at: string;
};
export type ReviewFile = {
  format: "gt-links-1";
  fictional: boolean;
  records: SourceRow[];
  log: Decision[];
};
function source(
  kind: Kind,
  row: number,
  values: Partial<typeof empty>,
): SourceRow {
  return { ...empty, ...values, kind, row, key: kind + " " + row };
}

const layouts = {
  Customers: {
    1: "Customer Name",
    2: "Company Name",
    3: "Phone Number",
    4: "Email",
    5: "Truck Plate",
    6: "Trailer Plate",
  },
  Reservations: {
    1: "Reservation ID",
    2: "Customer Name",
    3: "Phone Number",
    4: "Arrival Date",
    5: "Departure Date",
    6: "Assigned Spot",
    7: "Total Price",
    8: "Reservation Status",
  },
  Payments: {
    1: "Payment Date",
    2: "Customer Name",
    3: "Spot Number",
    4: "Total Paid",
    5: "Payment Method",
    6: "Employee Name",
    7: "Stay ID",
  },
  "Monthly Customers": {
    1: "Customer Name",
    2: "Spot Number",
    3: "Monthly Rate",
    4: "Next Payment Date",
    7: "Stay ID",
  },
  "Parking Spots": {
    1: "Spot Number",
    2: "Status",
    3: "Customer Name",
    15: "Stay ID",
    26: "Stay ID",
    27: "Spot Number",
    28: "Customer Name",
    35: "Amount Due",
    41: "Previously Recorded Paid",
    46: "Amount Paid",
  },
};
export function parseFiles(texts: string[]): ReviewFile {
  const records: SourceRow[] = [];
  const seen = new Set<string>();
  for (const text of texts) {
    const { data, errors } = Papa.parse<string[]>(text, {
      delimiter: ",",
      skipEmptyLines: false,
    });
    const tab = Object.entries(layouts).find(([, layout]) =>
      Object.entries(layout).every(([i, h]) => data[5]?.[+i]?.trim() === h),
    )?.[0];
    if (errors.length || !tab)
      throw Error(
        "Check CSV formatting and original row 6 headers. Select only the supported sheets.",
      );
    if (seen.has(tab)) throw Error("Choose just one " + tab + " export.");
    seen.add(tab);
    data.slice(6).forEach((row, n) => {
      const i = n + 7;
      const r = Array.from({ length: 48 }, (_, j) => row[j]?.trim() || "");
      const filled = (a: number, b: number) => r.slice(a, b).some(Boolean);
      if (tab === "Customers" && filled(1, 7))
        records.push(
          source("Customer", i, {
            name: r[1],
            company: r[2],
            phone: r[3],
            email: r[4],
            truck: r[5],
            trailer: r[6],
          }),
        );
      if (tab === "Reservations" && filled(2, 9))
        records.push(
          source("Reservation", i, {
            ref: r[1],
            name: r[2],
            phone: r[3],
            start: r[4],
            end: r[5],
            space: r[6],
            amount: r[7],
            status: r[8],
          }),
        );
      if (tab === "Payments" && filled(1, 8))
        records.push(
          source("Payment", i, {
            start: r[1],
            name: r[2],
            space: r[3],
            amount: r[4],
            method: r[5].toLowerCase() === "card" ? "Square" : r[5],
            staff: r[6],
            ref: r[7],
          }),
        );
      if (tab === "Monthly Customers" && filled(1, 6))
        records.push(
          source("Monthly", i, {
            name: r[1],
            space: r[2],
            amount: r[3],
            end: r[4],
            ref: r[7],
          }),
        );
      if (tab === "Parking Spots") {
        if (filled(27, 40) || r[41] || r[43])
          records.push(
            source("Stay", i, {
              ref: r[26],
              space: r[27],
              name: r[28],
              phone: r[29],
              truck: r[30],
              trailer: r[31],
              start: r[32],
              end: r[33],
              amount: r[35],
              prior: r[41],
              paid: r[46],
            }),
          );
        if (r[2] === "Occupied")
          records.push(
            source("Snapshot", i, {
              ref: r[15],
              space: r[1],
              name: r[3],
              phone: r[4],
              truck: r[5],
              trailer: r[6],
              start: r[7],
              end: r[8],
              amount: r[10],
              paid: r[11],
            }),
          );
      }
    });
  }
  if (!records.length) throw Error("No populated source records found.");
  return { format: "gt-links-1", fictional: false, records, log: [] };
}

export function sampleLinks(): ReviewFile {
  const person = {
    name: "Jamie Reed",
    phone: "(555) 010-2244",
    truck: "DEMO-02",
  };
  return {
    format: "gt-links-1",
    fictional: true,
    log: [],
    records: [
      source("Customer", 7, { ...person, company: "Demo Freight" }),
      source("Customer", 8, {
        name: "J. Reed",
        phone: "+1 555 010 2244",
        truck: "DEMO02",
      }),
      source("Customer", 9, {
        name: "Taylor Quinn",
        company: "Demo Freight",
        phone: "5550109988",
      }),
      source("Stay", 7, {
        ...person,
        space: "2",
        ref: "0007",
        start: "12/01/2026",
        end: "12/03/2026",
        amount: "60",
        prior: "60",
        paid: "60",
      }),
      source("Reservation", 7, {
        name: "Taylor Quinn",
        phone: "5550109988",
        ref: "RES-12",
        amount: "90",
        start: "12/08/2026",
        end: "12/11/2026",
        status: "Confirmed",
      }),
      source("Payment", 7, {
        name: "Jamie Reed",
        ref: "0007",
        space: "2",
        amount: "60",
        staff: "Demo",
        method: "Square",
        start: "12/01/2026",
      }),
      source("Payment", 8, {
        name: "Jamie Reed",
        ref: "0007",
        space: "3",
        amount: "60",
        staff: "Demo",
        method: "Square",
        start: "12/02/2026",
      }),
      source("Payment", 9, {
        name: "Taylor Quinn",
        amount: "30",
        method: "Zelle",
        staff: "Demo",
        start: "12/06/2026",
      }),
    ],
  };
}

export function cents(value: string) {
  const m = /^\$?\s*((?:\d{1,3}(?:,\d{3})+|\d+))(?:\.(\d{1,2}))?$/.exec(
    value.trim(),
  );
  if (!m) return 0;
  const n =
    Number(m[1].replaceAll(",", "")) * 100 +
    Number((m[2] || "").padEnd(2, "0"));
  return Number.isSafeInteger(n) ? n : 0;
}
const norm = (v: string) =>
  v
    .toLowerCase()
    .normalize("NFKC")
    .replace(/[^\p{L}\p{N}]/gu, "");
const phone = (v: string) => v.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
const same = (a: string, b: string) => !!norm(a) && norm(a) === norm(b);
export function evidence(a: SourceRow, b: SourceRow) {
  const why: string[] = [];
  if (
    a.ref &&
    a.ref === b.ref &&
    (a.kind === "Reservation") === (b.kind === "Reservation")
  )
    why.push("Stay ID");
  if (phone(a.phone).length >= 7 && phone(a.phone) === phone(b.phone))
    why.push("Phone");
  if (a.email && a.email.toLowerCase() === b.email.toLowerCase())
    why.push("Email");
  if (same(a.name, b.name)) why.push("Name");
  if (same(a.truck, b.truck) || same(a.trailer, b.trailer)) why.push("Plate");
  if (same(a.company, b.company)) why.push("Company");
  return why;
}
export function exactTargets(p: SourceRow, rows: SourceRow[]) {
  if (!p.ref) return [];
  const exact = rows.filter((x) => x.ref === p.ref);
  const stays = exact.filter((x) => x.kind === "Stay");
  if (stays.length) return stays;
  return exact.filter((x) => x.kind === "Reservation");
}
export function possibleDuplicates(p: SourceRow, rows: SourceRow[]) {
  return rows.filter(
    (x) =>
      x.kind === "Payment" &&
      p.key !== x.key &&
      cents(p.amount) > 0 &&
      cents(x.amount) === cents(p.amount) &&
      ((p.ref && p.ref === x.ref) ||
        (same(p.name, x.name) && (!p.ref || !x.ref || p.start === x.start)) ||
        (p.start &&
          p.start === x.start &&
          p.space &&
          p.space === x.space &&
          p.method === x.method)),
  );
}
export function warnings(
  p: SourceRow,
  t: SourceRow | undefined,
  rows: SourceRow[],
) {
  const list: string[] = [];
  const hits = exactTargets(p, rows);
  if (!cents(p.amount)) list.push("No valid positive receipt amount");
  if (!hits.length) list.push("No matching ID");
  else if (hits.length > 1) list.push("Ambiguous ID");
  else if (t && t.ref !== p.ref) list.push("Different ID");
  else if (t && t.kind !== "Payment" && t.key !== hits[0].key)
    list.push("Different destination");
  if (t?.space && p.space && t.space !== p.space) list.push("Space differs");
  if (t?.name && p.name && !same(t.name, p.name))
    list.push("Customer name differs");
  if (t?.status && /cancel|no.show/i.test(t.status))
    list.push("Inactive reservation");
  if (!p.start || !p.staff || !p.method)
    list.push("Missing date, employee or method");
  if (possibleDuplicates(p, rows).length)
    list.push("Possible repeated receipt");
  return list;
}
export const decisions = (log: Decision[]) =>
  new Map(log.map((x) => [x.key, x]));
export const isBill = (r: SourceRow) =>
  r.kind === "Stay" || r.kind === "Reservation";
export function validate(
  rows: SourceRow[],
  latest: Map<string, Decision>,
  d: Decision,
) {
  const r = rows.find((x) => x.key === d.key),
    t = rows.find((x) => x.key === d.target);
  if (
    !r ||
    !d.actor.trim() ||
    !Number.isFinite(Date.parse(d.at)) ||
    d.reason.length > 500
  )
    return false;
  const linked = [...latest.values()].some(
    (x) =>
      x.target === r.key && (x.choice === "Linked" || x.choice === "Duplicate"),
  );
  if (d.choice === "Held") return !linked && !d.target && !!d.reason.trim();
  if (r.kind !== "Payment") {
    if (d.choice === "Primary")
      return !d.target && !!(r.name || r.company || r.phone || r.email);
    return (
      !linked &&
      d.choice === "Linked" &&
      !!t &&
      t.kind !== "Payment" &&
      t !== r &&
      latest.get(t.key)?.choice === "Primary" &&
      !!d.reason.trim()
    );
  }
  if (!t || !cents(r.amount)) return false;
  if (d.choice === "Duplicate")
    return (
      !linked &&
      t.kind === "Payment" &&
      latest.get(t.key)?.choice === "Matched" &&
      cents(t.amount) === cents(r.amount) &&
      !!d.reason.trim()
    );
  const allocated = rows.reduce((sum, x) => {
    const decision = latest.get(x.key);
    return (
      sum +
      (x !== r && decision?.choice === "Matched" && decision.target === t.key
        ? cents(x.amount)
        : 0)
    );
  }, 0);
  const excess = !!t.amount && allocated + cents(r.amount) > cents(t.amount);
  return (
    d.choice === "Matched" &&
    isBill(t) &&
    !!t.ref &&
    ((!warnings(r, t, rows).length && !excess) || !!d.reason.trim())
  );
}
export function restore(text: string): ReviewFile {
  try {
    const f: ReviewFile = JSON.parse(text);
    if (
      f.format !== "gt-links-1" ||
      typeof f.fictional !== "boolean" ||
      !Array.isArray(f.records) ||
      !f.records.length ||
      !Array.isArray(f.log)
    )
      throw Error();
    const seen = new Set();
    for (const x of f.records) {
      if (
        !kinds.includes(x.kind) ||
        !Number.isInteger(x.row) ||
        x.row < 7 ||
        x.key !== x.kind + " " + x.row ||
        seen.has(x.key) ||
        Object.keys(empty).some(
          (k) => typeof x[k as keyof typeof empty] !== "string",
        )
      )
        throw Error();
      seen.add(x.key);
    }
    const latest = new Map<string, Decision>();
    for (const d of f.log) {
      if (
        typeof d.target !== "string" ||
        typeof d.reason !== "string" ||
        !validate(f.records, latest, d)
      )
        throw Error();
      latest.set(d.key, d);
    }
    return f;
  } catch {
    throw Error("Choose a valid customer and payment review file.");
  }
}
