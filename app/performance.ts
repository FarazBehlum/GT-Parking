import { chargeTotal, discountTotal } from "./model";
import {
  type Data,
  type Rental,
  anniversary,
  billingPeriods,
  day,
  endOfStay,
  invoiceNumber,
  stamp,
} from "./model";

export type Snapshot = Pick<
  Data,
  "spaces" | "rentals" | "expenses" | "payments"
> & {
  asOf: string;
  moves: { rental: number; at: string; previous: number }[];
  receiptSpaces: Record<number, number>;
};

const cents = (value: number) => Math.round(value * 100);
const midnight = (date: string) => Date.parse(stamp(date + "T00:00"));
function metrics() {
  return { charges: 0, receipts: 0, occupied: 0, leased: 0 };
}
function period(label: string, start: number, end: number) {
  return { label, start, end, ...metrics(), expenses: 0 };
}
export function performanceReport(data: Snapshot, from: string, to: string) {
  const now = Date.parse(data.asOf);
  const start = midnight(from),
    end = Math.min(now, endOfStay(to));
  const months = new Map<string, ReturnType<typeof period>>();
  for (
    let date = from.slice(0, 7) + "-01";
    date <= to;
    date = anniversary(date, 1)
  ) {
    const next = anniversary(date, 1);
    months.set(
      date.slice(0, 7),
      period(
        date,
        Math.max(start, midnight(date)),
        Math.min(end, midnight(next)),
      ),
    );
  }
  const days: ReturnType<typeof period>[] = [];
  if ((Date.parse(to) - Date.parse(from)) / 86400000 < 31) {
    for (let date = from; date <= to; date = anniversary(date, 0, 1))
      days.push(period(date, midnight(date), Math.min(end, endOfStay(date))));
  }
  const windows = [...months.values(), ...days];
  const byDay = new Map(days.map((d) => [d.label, d]));
  const totals = period("Total", start, end);
  const spaces = new Map(
    data.spaces.map((s) => [
      s.id,
      { id: s.id, ...metrics(), rentals: new Set<number>() },
    ]),
  );
  const moves = new Map<number, { at: number; previous: number }[]>();
  for (const m of data.moves) {
    const list = moves.get(m.rental) || [];
    list.push({ at: Date.parse(m.at), previous: m.previous });
    moves.set(m.rental, list);
  }
  // The next move's previous space is the assignment at that instant.
  const spaceAt = (r: Rental, at: number) =>
    moves.get(r.id)?.find((m) => m.at > at)?.previous ?? r.space;
  const rentals = new Map(data.rentals.map((r) => [r.id, r]));
  const payments = new Map(data.payments.map((p) => [p.id, p]));
  const paid = new Map<string, number>();
  const tenders: Record<string, number> = {
    Cash: 0,
    Zelle: 0,
    "Wire transfer": 0,
    Square: 0,
    "Third-party site": 0,
  };
  const collections = { ...tenders };
  const balances: {
    rental: number;
    invoice: string;
    space: number;
    due: string;
    amount: number;
    age: number | null;
  }[] = [];
  const today = day(data.asOf);
  const inRange = (date: string) => date >= from && date <= to;
  for (const p of data.payments) {
    const amount = cents(p.amount);
    const invoice = invoiceNumber(p.rental, (p.billing_month || 1) - 1);
    paid.set(invoice, (paid.get(invoice) || 0) + amount);
    const date = day(p.created);
    if (!inRange(date)) continue;
    const original = payments.get(p.original) || p;
    const r = rentals.get(p.rental)!;
    const bay = spaces.get(
      data.receiptSpaces[original.id] ??
        spaceAt(r, Date.parse(original.created)),
    )!;
    bay.receipts += amount;
    bay.rentals.add(r.id);
    totals.receipts += amount;
    tenders[p.method] = (tenders[p.method] || 0) + amount;
    if (amount > 0)
      collections[p.method] = (collections[p.method] || 0) + amount;
    months.get(date.slice(0, 7))!.receipts += amount;
    const daily = byDay.get(date);
    if (daily) daily.receipts += amount;
  }
  for (const expense of data.expenses) {
    if (!inRange(expense.day)) continue;
    const amount = cents(expense.amount);
    totals.expenses += amount;
    months.get(expense.day.slice(0, 7))!.expenses += amount;
    const daily = byDay.get(expense.day);
    if (daily) daily.expenses += amount;
  }
  let unpriced = 0;
  for (const r of data.rentals) {
    if (r.state === "cancelled") continue;
    if (r.price == null) unpriced++;
    else
      billingPeriods(r).forEach((bill, i) => {
        const invoice = invoiceNumber(r.id, i);
        // Extra charges count with the invoice period they were added to.
        const amount =
          cents(bill.amount) +
          cents(chargeTotal(r, i)) -
          cents(discountTotal(r, i));
        if (inRange(bill.start)) {
          const at = Math.max(
            midnight(bill.start),
            Date.parse(r.checked_in || r.arrival),
          );
          const bay = spaces.get(spaceAt(r, at))!;
          bay.charges += amount;
          bay.rentals.add(r.id);
          totals.charges += amount;
          months.get(bill.start.slice(0, 7))!.charges += amount;
          const daily = byDay.get(bill.start);
          if (daily) daily.charges += amount;
        }
        const balance = amount - (paid.get(invoice) || 0);
        if (balance > 0) {
          const due =
            r.checked_out && r.terms === "departure" && !r.months?.length
              ? day(r.checked_out)
              : bill.due;
          balances.push({
            rental: r.id,
            invoice,
            space: r.space,
            due,
            amount: balance,
            age: due ? (Date.parse(today) - Date.parse(due)) / 86400000 : null,
          });
        }
      });
    const field = r.lease_type ? "leased" : "occupied";
    const begin = r.lease_type ? r.arrival : r.checked_in;
    if (!begin) continue;
    let cursor = Math.max(start, Date.parse(begin));
    const limit = Math.min(
      end,
      r.checked_out ? Date.parse(r.checked_out) : end,
      r.lease_type ? Date.parse(r.departure) : end,
    );
    if (!(cursor < limit)) continue;
    totals[field] += limit - cursor;
    for (const m of windows)
      m[field] += Math.max(
        0,
        Math.min(limit, m.end) - Math.max(cursor, m.start),
      );
    for (const move of moves.get(r.id) || []) {
      if (move.at <= cursor) continue;
      const bay = spaces.get(move.previous)!;
      bay[field] += Math.min(limit, move.at) - cursor;
      bay.rentals.add(r.id);
      cursor = move.at;
      if (cursor >= limit) break;
    }
    if (cursor < limit) {
      const bay = spaces.get(r.space)!;
      bay[field] += limit - cursor;
      bay.rentals.add(r.id);
    }
  }
  balances.sort((a, b) => (b.age ?? -Infinity) - (a.age ?? -Infinity));
  return {
    totals,
    months: [...months.values()],
    days,
    spaces: [...spaces.values()],
    balances,
    unpriced,
    tenders,
    collections,
  };
}
