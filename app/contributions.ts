import type { EventRow } from "./team";
import type { Data } from "./model";

export async function activityPages(
  read: (offset: number) => Promise<{ total: number; rows: EventRow[] }>,
  active: () => boolean,
) {
  const rows: EventRow[] = [];
  let total: number | undefined;
  do {
    const page = await read(rows.length);
    if (!active()) return [];
    total ??= page.total;
    if (total !== page.total || (!page.rows.length && rows.length < total))
      throw Error("Activity changed during loading. Refresh the report.");
    rows.push(...page.rows);
  } while (rows.length < total);
  if (new Set(rows.map((r) => r.ref)).size !== total)
    throw Error("Activity changed during loading. Refresh the report.");
  return rows;
}

export function contributions(
  d: Pick<Data, "employees" | "payments" | "reportScope">,
  events: EventRow[],
  from: string,
  to: string,
  localDay: (date: string) => string,
) {
  const stays = new Set(d.reportScope?.stays),
    expenses = new Set(d.reportScope?.expenses);
  const people = new Map(d.employees.map((e) => [e.id, e.name]));
  const grouped = new Map<string, EventRow[]>();
  for (const row of events) {
    if (
      stays.has(Number(row.rental)) ||
      (row.action === "expense" &&
        expenses.has(Number(row.summary?.replace("Expense #", ""))))
    )
      continue;
    if (!people.has(row.employee)) people.set(row.employee, row.actor);
    if (!grouped.has(row.employee)) grouped.set(row.employee, []);
    grouped.get(row.employee)!.push(row);
  }
  const payments = d.payments.filter((p) => {
    const date = localDay(p.created);
    return !stays.has(p.rental) && date >= from && date <= to;
  });
  return Array.from(people, ([id, name]) => {
    const rows = grouped.get(id) ?? [];
    const counts = new Map<string, number>();
    for (const r of rows) counts.set(r.action, (counts.get(r.action) ?? 0) + 1);
    const entries = payments.filter((p) => p.employee === id);
    const amount = (kind?: string) =>
      entries.reduce(
        (n, p) =>
          !kind || p.kind === kind ? n + Math.round(p.amount * 100) : n,
        0,
      ) / 100;
    return {
      id,
      name,
      rows,
      counts,
      entries,
      gross: amount("payment"),
      refunds: amount("refund"),
      corrections: amount("correction"),
      net: amount(),
      payments: entries.filter((p) => p.kind === "payment").length,
    };
  }).sort((a, b) => a.name.localeCompare(b.name));
}
