import {
  cents,
  decisions,
  evidence,
  exactTargets,
  warnings,
  type ReviewFile,
} from "./reconcile";
import { type Packet } from "./occupancy";

export type Opening = {
  id: string;
  space: string;
  row: number;
  monthlyRow?: number | null;
  charge: number;
  paid: number;
  discount: number;
  discountNote?: string;
  balance: number;
};
export type Finding = {
  key: string;
  tab: number;
  label: string;
  status: "Approved" | "Excluded" | "Held" | "Pending" | "Flagged";
  detail: string;
};
export const areas = [
  "Physical occupancy",
  "Customers & duplicates",
  "Payment matching",
  "Opening balances",
];

function amount(value: unknown) {
  if (typeof value !== "string" || !/^-?\d+(\.\d{1,2})?$/.test(value))
    throw Error();
  const n =
    Number(value.replace("-", "").split(".")[0]) * 100 +
    Number((value.split(".")[1] || "").padEnd(2, "0"));
  if (!Number.isSafeInteger(n)) throw Error();
  return value.startsWith("-") ? -n : n;
}
export function readOpening(data: unknown): Opening[] {
  try {
    const input = data as {
      imported: boolean;
      reviewed_due: string;
      folios: Record<
        string,
        {
          space: string;
          register_row: number;
          monthly_row?: number | null;
          agreed: string;
          paid: string;
          balance: string;
          status: string;
          discount: null | {
            amount: string;
            reason: string;
            recorded_by: string;
            recorded_at: string;
          };
        }
      >;
    };
    if (
      input.imported !== false ||
      !input.folios ||
      Array.isArray(input.folios)
    )
      throw Error();
    const rows = Object.entries(input.folios).map(([id, f]) => {
      const charge = amount(f.agreed),
        paid = amount(f.paid),
        balance = amount(f.balance);
      const discount = f.discount === null ? 0 : amount(f.discount.amount);
      if (
        f.discount &&
        ![
          f.discount.reason,
          f.discount.recorded_by,
          f.discount.recorded_at,
        ].every((s) => typeof s === "string" && s.trim())
      )
        throw Error();
      if (
        !id.trim() ||
        typeof f.space !== "string" ||
        !Number.isInteger(f.register_row) ||
        f.register_row < 7 ||
        (f.monthly_row != null &&
          (!Number.isInteger(f.monthly_row) || f.monthly_row < 7)) ||
        charge < 0 ||
        paid < 0 ||
        discount < 0 ||
        discount > charge ||
        balance !== charge - paid - discount ||
        f.status !== (balance > 0 ? "open" : balance < 0 ? "credit" : "settled")
      )
        throw Error();
      return {
        id,
        space: f.space,
        row: f.register_row,
        monthlyRow: f.monthly_row,
        charge,
        paid,
        discount,
        discountNote: f.discount
          ? [
              f.discount.reason,
              f.discount.recorded_by,
              f.discount.recorded_at,
            ].join(" · ")
          : undefined,
        balance,
      };
    });
    if (
      !rows.length ||
      new Set(rows.map((r) => r.row)).size !== rows.length ||
      rows.reduce((n, x) => n + Math.max(0, x.balance), 0) !==
        amount(input.reviewed_due)
    )
      throw Error();
    return rows;
  } catch {
    throw Error(
      "Check opening_folios.json. The review must contain valid rows, documented discounts and matching totals.",
    );
  }
}
export function summarize(
  packet?: Packet,
  review?: ReviewFile,
  opening?: Opening[],
) {
  const findings: Finding[] = [];
  const missing: string[] = [];
  const checks = new Map(packet?.checks.map((c) => [c.space, c]));
  if (!packet) missing.push("Occupancy review");
  for (const b of packet?.bays || []) {
    const check = checks.get(b.space);
    findings.push({
      tab: 0,
      key: String(b.space),
      label: "Space " + b.space,
      status: check
        ? check.approved
          ? "Approved"
          : "Held"
        : b.flags.length
          ? "Flagged"
          : "Pending",
      detail: check
        ? [check.observed, check.note, check.actor].filter(Boolean).join(" · ")
        : b.flags.join(" · ") || "Awaiting physical check",
    });
  }
  const records = review?.records || [],
    latest = decisions(review?.log || []);
  const stays = records.filter((x) => x.kind === "Stay"),
    receipts = records.filter((x) => x.kind === "Payment");
  if (!stays.length) missing.push("Stay register");
  if (!records.some((x) => x.kind === "Reservation"))
    missing.push("Reservation records");
  if (!receipts.length) missing.push("Payment records");
  if (!opening) missing.push("Reviewed opening folios");
  const matched = new Map<string, number>();
  for (const r of records) {
    const d = latest.get(r.key),
      pay = r.kind === "Payment";
    if (d?.choice === "Matched")
      matched.set(d.target, (matched.get(d.target) || 0) + cents(r.amount));
    let issues: string[] = [];
    if (!d) {
      if (pay) issues = warnings(r, exactTargets(r, records)[0], records);
      else if (
        records.some(
          (x) => x !== r && x.kind !== "Payment" && evidence(r, x).length,
        )
      )
        issues.push("Possible identity match");
    }
    findings.push({
      tab: pay ? 2 : 1,
      key: r.key,
      label: [r.key, r.ref, r.name || r.company].filter(Boolean).join(" · "),
      status: d
        ? d.choice === "Held"
          ? "Held"
          : d.choice === "Duplicate"
            ? "Excluded"
            : "Approved"
        : issues.length
          ? "Flagged"
          : "Pending",
      detail: d
        ? [d.choice, d.target, d.reason, d.actor].filter(Boolean).join(" · ")
        : issues.join(" · ") || "Awaiting review",
    });
  }
  if (packet && review && !review.fictional) {
    const snapshots = records.filter((x) => x.kind === "Snapshot");
    const occupied = packet.bays.filter((b) => b.occupied);
    if (
      snapshots.length !== occupied.length ||
      occupied.some(
        (b) =>
          !snapshots.some(
            (r) =>
              r.row === b.row &&
              r.space === String(b.space) &&
              r.ref === b.stay &&
              r.name === b.name &&
              r.start === b.start &&
              r.end === b.end &&
              r.truck === b.truck &&
              r.trailer === b.trailer,
          ),
      )
    )
      missing.push("Matching occupancy and customer export sets");
  }
  const finance: Finding[] = [];
  const checksById = new Map<
    string,
    { finding: Finding; sources: Finding[]; matched: number }
  >();
  const totals = {
    approved: { due: 0, credit: 0 },
    unresolved: { due: 0, credit: 0 },
  };
  const byKey = new Map(
    findings.filter((x) => x.tab === 1 || x.tab === 2).map((x) => [x.key, x]),
  );
  const approvedIdentity = (key: string) =>
    byKey.get(key)?.status === "Approved";
  for (const f of opening || []) {
    const matches = stays.filter((s) => s.ref === f.id);
    const stay = matches[0],
      issues: string[] = [];
    const sources = matches.map((s) => byKey.get(s.key)!);
    const related = receipts.filter((r) => {
      const decision = latest.get(r.key);
      if (decision?.choice === "Matched")
        return matches.some((s) => s.key === decision.target);
      return r.ref === f.id && decision?.choice !== "Duplicate";
    });
    const receiptTotal = matches.reduce(
      (sum, s) => sum + (matched.get(s.key) || 0),
      0,
    );
    if (matches.length !== 1)
      issues.push(matches.length ? "Ambiguous stay ID" : "Missing stay ID");
    else {
      if (!receipts.length) issues.push("Payment records not loaded");
      if (!approvedIdentity(stay.key))
        issues.push("Stay identity needs approval");
      if (stay.row !== f.row || stay.space !== f.space)
        issues.push("Register row or space differs");
      const contract =
        f.monthlyRow == null
          ? stay
          : records.find(
              (x) =>
                x.kind === "Monthly" &&
                x.row === f.monthlyRow &&
                x.ref === f.id &&
                x.space === f.space,
            );
      if (contract && contract !== stay) {
        sources.push(byKey.get(contract.key)!);
        if (!approvedIdentity(contract.key))
          issues.push("Monthly identity needs approval");
      }
      if (!contract?.amount || cents(contract.amount) !== f.charge)
        issues.push("Check agreed charge against source");
      if (!stay.paid || cents(stay.paid) !== f.paid)
        issues.push("Recorded payments differ");
      if ((matched.get(stay.key) || 0) !== f.paid)
        issues.push("Matched receipts differ from reviewed payments");
    }
    for (const r of related) {
      const source = byKey.get(r.key)!;
      sources.push({
        ...source,
        label: [r.key, r.method, (cents(r.amount) / 100).toFixed(2) + " USD"]
          .filter(Boolean)
          .join(" · "),
      });
    }
    if (related.some((r) => latest.get(r.key)?.choice !== "Matched"))
      issues.push("Payment with this stay ID needs review");
    const finding: Finding = {
      tab: 3,
      key: "folio:" + f.id,
      label: "Space " + (f.space || "—") + " · " + f.id,
      status: issues.length ? "Flagged" : "Approved",
      detail:
        issues.join(" · ") || "Reviewed folio agrees with matched payments",
    };
    finance.push(finding);
    checksById.set(f.id, { finding, sources, matched: receiptTotal });
    const group = issues.length ? totals.unresolved : totals.approved;
    group.due += Math.max(f.balance, 0);
    group.credit += Math.max(-f.balance, 0);
  }
  for (const s of stays) {
    if (!s.ref || !opening?.some((f) => f.id === s.ref && f.row === s.row)) {
      finance.push({
        tab: 3,
        key: s.key,
        label: [s.key, s.ref].filter(Boolean).join(" · "),
        status: "Flagged",
        detail: !s.amount
          ? "Price pending · excluded from totals"
          : "No reviewed opening folio",
      });
    }
  }
  findings.push(...finance);
  const unresolved = findings.filter(
    (x) => x.status === "Flagged" || x.status === "Held",
  );
  const pending = findings.filter((x) => x.status === "Pending");
  return {
    findings,
    checksById,
    totals,
    unresolved,
    pending,
    missing,
    matched: [...matched.values()].reduce((a, b) => a + b, 0),
    due: opening?.reduce((n, x) => n + Math.max(0, x.balance), 0),
    credit: opening?.reduce((n, x) => n + Math.max(0, -x.balance), 0),
  };
}
