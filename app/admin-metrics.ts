import type { Data, Rental } from "./model";
import type { Ticket } from "./reports";
import type { contributions } from "./contributions";
export type PersonStats = ReturnType<typeof contributions>[number];
export type Dates = { from: string; to: string };
export function inPeriod(date: string, range: Dates) {
  return !!date && date >= range.from && date <= range.to;
}
export function rate(n: number, total: number) {
  return total ? ((100 * n) / total).toFixed(1) + "%" : "—";
}
export function shifts(
  payments: Data["payments"],
  start: number,
  hour: (date: string) => number,
) {
  const buckets = Array.from({ length: 3 }, (_, i) => ({
    start: (start + i * 8) % 24,
    count: 0,
    gross: 0,
    adjustments: 0,
    net: 0,
  }));
  for (const p of payments) {
    const b = buckets[Math.floor(((hour(p.created) - start + 24) % 24) / 8)];
    const amount = Math.round(p.amount * 100);
    if (p.kind === "payment") {
      b.count++;
      b.gross += amount;
    } else b.adjustments += amount;
    b.net += amount;
  }
  return buckets;
}
export function retention(
  stays: Rental[],
  range: Dates,
  day: (date: string) => string,
) {
  const visits = new Map<number, { prior: number; current: Rental[] }>();
  for (const r of stays) {
    if (!r.checked_in || r.state === "cancelled" || r.no_show) continue;
    const date = day(r.checked_in);
    if (date > range.to) continue;
    const v = visits.get(r.customer) ?? { prior: 0, current: [] as Rental[] };
    if (date < range.from) v.prior++;
    else v.current.push(r);
    visits.set(r.customer, v);
  }
  const list = Array.from(visits, ([customer, v]) => ({ customer, ...v }));
  const active = list.filter((v) => v.current.length);
  const returning = active.filter((v) => v.prior > 0).length;
  const prior = list.filter((v) => v.prior > 0).length;
  return {
    active,
    returning,
    prior,
    repeats: active.reduce(
      (sum, v) => sum + v.current.length - (v.prior ? 0 : 1),
      0,
    ),
  };
}
export function outcomes(
  stays: Rental[],
  range: Dates,
  day: (date: string) => string,
) {
  const arrivals = stays.filter(
    (r) =>
      r.arrival &&
      inPeriod(day(r.arrival), range) &&
      (r.state !== "cancelled" || r.no_show || r.cancelled_at),
  );
  const cancelled = arrivals.filter((r) => !r.no_show && r.cancelled_at);
  const missed = arrivals.filter((r) => r.no_show);
  return { arrivals, cancelled, missed };
}
export function openIssues(tickets: Ticket[], today: string) {
  const groups = new Map<string, Ticket[]>();
  for (const t of tickets) {
    const latest = t.entries[0];
    if (!latest || latest.status === "Resolved") continue;
    const id = latest.assigned || "";
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id)!.push(t);
  }
  return Array.from(groups, ([id, items]) => ({
    id,
    items,
    overdue: items.filter((t) => t.entries[0].due && t.entries[0].due! < today)
      .length,
    urgent: items.filter((t) => t.urgent).length,
  }));
}
export function trends(people: PersonStats[], day: (date: string) => string) {
  const periods = new Map<
    string,
    { actions: number; reservations: number; net: number; payments: number }
  >();
  function row(date: string) {
    const month = day(date).slice(0, 7);
    if (!periods.has(month))
      periods.set(month, { actions: 0, reservations: 0, net: 0, payments: 0 });
    return periods.get(month)!;
  }
  for (const p of people) {
    for (const event of p.rows) {
      const r = row(event.created);
      r.actions++;
      if (event.action === "reserve") r.reservations++;
    }
    for (const payment of p.entries) {
      const r = row(payment.created);
      r.net += Math.round(payment.amount * 100);
      if (payment.kind === "payment") r.payments++;
    }
  }
  return Array.from(periods).sort(([a], [b]) => b.localeCompare(a));
}
