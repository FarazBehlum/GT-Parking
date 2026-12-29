import { useState, useEffect } from "react";
import { formatInTimeZone } from "date-fns-tz";
import {
  call,
  confirmationNumber,
  day,
  money,
  time,
  zone,
  type Data,
  type Rental,
} from "./model";
import type { Ticket } from "./reports";
import {
  inPeriod,
  openIssues,
  outcomes,
  rate,
  retention,
  shifts,
  trends,
  type Dates,
  type PersonStats,
} from "./admin-metrics";
export const views = [
  "Employee contributions",
  "Employee trends",
  "Revenue by shift",
  "Discounts and payment exceptions",
  "Cancellations and no-shows",
  "Unresolved issues by employee",
  "Customer retention and repeat bookings",
];
const clock = (hour: number) => String(hour % 24).padStart(2, "0") + ":00";
export function AdminDetails({
  d,
  range,
  today,
  show,
  view,
  people = [],
}: {
  d: Data;
  range: Dates;
  today: string;
  show: (r: Rental) => void;
  view: number;
  people?: PersonStats[];
}) {
  const [start, set] = useState(0);
  const [tickets, load] = useState<Ticket[]>();
  const [error, fail] = useState("");
  useEffect(() => {
    if (view !== 5) return;
    let live = true;
    call("reportRead")
      .then((rows) => {
        if (live) {
          load(rows);
          fail("");
        }
      })
      .catch((e) => {
        if (live) fail(e.message);
      });
    return () => {
      live = false;
    };
  }, [view, d]);
  const staff = (id: string) =>
    id
      ? (d.employees.find((e) => e.id === id)?.name || "Unknown") +
        " · " +
        id.slice(-6)
      : "Unassigned";
  const stay = (r: Rental) => (
    <button key={r.id} onClick={() => show(r)}>
      {confirmationNumber(r.id)}
    </button>
  );
  const included = (date: string) => inPeriod(day(date), range);
  if (view === 1) {
    const rows = trends(people, day);
    return (
      <>
        <small>
          Monthly totals for the selected dates. Only months with activity
          appear. Select an employee to see their trend.
        </small>
        {!rows.length && <p>No activity in this period.</p>}
        {rows.map(([month, v]) => (
          <div className="teamEvent" key={month}>
            <strong>{month}</strong>
            <div>
              {v.actions} actions · {v.reservations} reservations
              <small>{v.payments} payments</small>
            </div>
            <b>{money(v.net / 100)} net</b>
          </div>
        ))}
      </>
    );
  }
  if (view === 2) {
    const rows = shifts(
      d.payments.filter((p) => included(p.created)),
      start,
      (date) => Number(formatInTimeZone(date, zone, "HH")),
    );
    return (
      <>
        <div className="rangeBar">
          <label>
            First shift starts
            <select value={start} onChange={(e) => set(Number(e.target.value))}>
              {Array.from({ length: 24 }, (_, h) => (
                <option value={h} key={h}>
                  {clock(h)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <small>
          Three eight-hour periods by transaction time, including online
          payments. Overnight transactions count on their calendar date. These
          are collections, independent of hours worked.
        </small>
        <h3>
          {money(rows.reduce((n, r) => n + r.net, 0) / 100)} net collected
        </h3>
        {rows.map((r) => (
          <div key={r.start} className="teamEvent">
            <strong>
              {clock(r.start)} – {clock(r.start + 8)}
            </strong>
            <div>
              {r.count} payments · {money(r.gross / 100)} gross
              <small>{money(r.adjustments / 100)} adjustments</small>
            </div>
            <b>{money(r.net / 100)} net</b>
          </div>
        ))}
      </>
    );
  }
  if (view === 3) {
    const items = [
      ...d.rentals.flatMap((r) =>
        (r.discounts || [])
          .filter((x) => included(x.created))
          .map((x) => ({
            key: "d" + x.id,
            kind: x.original ? "Discount reversal" : "Discount",
            date: x.created,
            who: staff(x.employee),
            amount: x.amount,
            note: x.reason,
            rental: r.id,
          })),
      ),
      ...d.payments
        .filter((p) => p.kind !== "payment" && included(p.created))
        .map((p) => ({
          key: "p" + p.id,
          kind: p.kind,
          date: p.created,
          who: staff(p.employee),
          amount: p.amount,
          note: [p.method, "Receipt #" + p.id, p.note]
            .filter(Boolean)
            .join(" · "),
          rental: p.rental,
        })),
    ].sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
    return (
      <>
        <p>{items.length} entries</p>
        {Array.from(new Set(items.map((i) => i.kind))).map((k) => {
          const group = items.filter((i) => i.kind === k);
          return (
            <details key={k} open>
              <summary>
                {k} ({group.length}) ·{" "}
                {money(
                  group.reduce((n, i) => n + Math.round(i.amount * 100), 0) /
                    100,
                )}
              </summary>
              {group.map((i) => {
                const r = d.rentals.find((r) => r.id === i.rental);
                return (
                  <div className="teamEvent" key={i.key}>
                    <div>
                      {money(i.amount)}
                      <small>{time(i.date)}</small>
                    </div>
                    <div>
                      <strong>{i.who}</strong>
                      <small>{i.note}</small>
                    </div>
                    {r && stay(r)}
                  </div>
                );
              })}
            </details>
          );
        })}
      </>
    );
  }
  if (view === 4) {
    const { arrivals, cancelled, missed } = outcomes(d.rentals, range, day);
    return (
      <>
        <p>
          {arrivals.length} stays by arrival date, including walk-ins. Rates use
          all these stays and can change as arrivals are processed.
        </p>
        {(
          [
            ["Cancellations", cancelled],
            ["No-shows", missed],
          ] as const
        ).map(([label, list]) => (
          <details key={label} open>
            <summary>
              {label} · {list.length} of {arrivals.length} (
              {rate(list.length, arrivals.length)})
            </summary>
            {list.map((r) => (
              <div key={r.id} className="teamEvent">
                <b>Space {r.space}</b>
                <div>
                  Arrival {day(r.arrival)}
                  {r.cancelled_at && (
                    <small>Cancelled {time(r.cancelled_at)}</small>
                  )}
                </div>
                {stay(r)}
              </div>
            ))}
          </details>
        ))}
      </>
    );
  }
  if (view === 5) {
    if (error) return <p role="alert">{error}</p>;
    if (!tickets) return <p role="status">Loading open issues…</p>;
    const groups = openIssues(
      tickets.filter(
        (t) => !t.rental || !d.reportScope?.stays.includes(t.rental),
      ),
      today,
    );
    return (
      <>
        <p>
          Current assignments as of {today} ·{" "}
          {groups.reduce((n, g) => n + g.items.length, 0)} unresolved
        </p>
        {groups.map((g) => (
          <details key={g.id} open>
            <summary>
              {staff(g.id)} · {g.items.length} open · {g.urgent} urgent ·{" "}
              {g.overdue} overdue
            </summary>
            {g.items.map((t) => {
              const e = t.entries[0];
              return (
                <div className="teamEvent" key={t.id}>
                  <strong>
                    #{t.id} {t.urgent && "Urgent"}
                  </strong>
                  <div>
                    {t.title}
                    <small>
                      {t.space ? "Space " + t.space : t.area} · {e.status}
                    </small>
                  </div>
                  <b>
                    {e.due
                      ? (e.due < today ? "Overdue " : "Due ") + e.due
                      : "No due date"}
                  </b>
                </div>
              );
            })}
          </details>
        ))}
      </>
    );
  }
  const { active, returning, prior, repeats } = retention(
    d.rentals,
    range,
    day,
  );
  return (
    <>
      <h3>{rate(returning, prior)} of previous customers returned</h3>
      <p>
        {returning} of {prior} customers with a check-in before the period
        returned. {active.length - returning} first-time customers · {repeats}{" "}
        repeat stays.
      </p>
      <small>
        Counts checked-in stays by customer account. Cancelled stays and
        no-shows are excluded. Multiple spaces can count as separate stays.
      </small>
      {active
        .sort((a, b) => b.current.length - a.current.length)
        .map((v) => (
          <details key={v.customer}>
            <summary>
              {d.customers.find((c) => c.id === v.customer)?.name ||
                "Customer #" + v.customer}{" "}
              · {v.current.length} stays ·{" "}
              {v.prior ? v.prior + " earlier" : "First visit"}
            </summary>
            <div className="cashTabs">{v.current.map(stay)}</div>
          </details>
        ))}
    </>
  );
}
