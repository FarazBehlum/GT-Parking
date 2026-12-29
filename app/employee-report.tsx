import { AdminDetails, views } from "./admin-details";
import { useState, useEffect, useMemo } from "react";
import {
  call,
  day,
  time,
  money,
  confirmationNumber,
  type Data,
  type Rental,
} from "./model";
import { labels, type EventRow } from "./team";
import { activityPages, contributions } from "./contributions";

export function EmployeeReport({
  d,
  show,
  today,
}: {
  d: Data;
  show: (r: Rental) => void;
  today: string;
}) {
  const [view, change] = useState(0);
  const [from, start] = useState(today.slice(0, 8) + "01"),
    [to, end] = useState(today);
  const [range, apply] = useState({ from, to });
  const [events, set] = useState<EventRow[]>(),
    [error, fail] = useState("");
  const [id, pick] = useState(""),
    [action, filter] = useState(""),
    [limit, more] = useState(30);
  const invalid =
    !from ||
    !to ||
    from > to ||
    to > today ||
    Date.parse(to) - Date.parse(from) > 365 * 86400000;
  useEffect(() => {
    let live = true;
    set(undefined);
    fail("");
    if (view > 1) return;
    activityPages(
      (offset) => call("teamActivity", { ...range, offset, category: "" }),
      () => live,
    )
      .then((rows) => {
        if (live) set(rows);
      })
      .catch((e) => {
        if (live) fail(e.message);
      });
    return () => {
      live = false;
    };
  }, [range, d, view]);
  const people = useMemo(
    () => (events ? contributions(d, events, range.from, range.to, day) : []),
    [events, range, d],
  );
  const person = people.find((e) => e.id === id);
  const rows = person?.rows.filter((r) => !action || r.action === action) ?? [];
  function select(value: string) {
    pick(value);
    filter("");
    more(30);
  }
  return (
    <section>
      <div className="rangeBar">
        <label>
          Report
          <select value={view} onChange={(e) => change(Number(e.target.value))}>
            {views.map((v, i) => (
              <option key={v} value={i}>
                {v}
              </option>
            ))}
          </select>
        </label>
      </div>
      <h2>{views[view]}</h2>
      {view !== 5 && (
        <>
          <form
            className="rangeBar"
            onSubmit={(e) => {
              e.preventDefault();
              if (!invalid) {
                apply({ from, to });
                select(id);
              }
            }}
          >
            <label>
              From
              <input
                type="date"
                required
                max={today}
                value={from}
                onChange={(e) => start(e.target.value)}
              />
            </label>
            <label>
              Through
              <input
                type="date"
                required
                max={today}
                value={to}
                onChange={(e) => end(e.target.value)}
              />
            </label>
            <button disabled={invalid}>Run report</button>
          </form>
          {invalid && <p role="alert">Choose up to 366 days through today.</p>}
          <p>
            {range.from} through {range.to} · Eastern time
          </p>
        </>
      )}
      {view > 1 ? (
        <AdminDetails
          key={view}
          d={d}
          range={range}
          today={today}
          show={show}
          view={view}
        />
      ) : (
        <>
          {" "}
          <small>
            Actions count logged events by the person who performed them.
            Reservations exclude walk-ins. Payments come from the ledger.
            Records linked to excluded stays and expenses are omitted.
          </small>
          {error ? (
            <p role="alert">{error}</p>
          ) : !events ? (
            <p role="status">Loading employee activity…</p>
          ) : (
            <>
              <div className="rangeBar">
                <label>
                  Employee
                  <select value={id} onChange={(e) => select(e.target.value)}>
                    <option value="">All employees</option>
                    {people.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} · {p.id.slice(-6)}
                      </option>
                    ))}
                  </select>
                </label>
                {person && (
                  <button onClick={() => select("")}>All employees</button>
                )}
              </div>
              {view === 1 ? (
                <AdminDetails
                  d={d}
                  range={range}
                  today={today}
                  show={show}
                  view={view}
                  people={person ? [person] : people}
                />
              ) : (
                <>
                  {" "}
                  {(person ? [person] : people).map((p) => (
                    <div className="teamEvent" key={p.id}>
                      <div>
                        <strong>{p.name}</strong>
                        <small>Account …{p.id.slice(-6)}</small>
                      </div>
                      <div>
                        <b>
                          {p.rows.length} actions ·{" "}
                          {p.counts.get("reserve") ?? 0} reservations ·{" "}
                          {p.counts.get("walk") ?? 0} walk-ins
                        </b>
                        <small>
                          {p.payments} payments · {money(p.gross)} gross ·{" "}
                          {money(p.net)} net
                        </small>
                      </div>
                      {!person && (
                        <button
                          aria-label={"Review " + p.name + " " + p.id.slice(-6)}
                          onClick={() => select(p.id)}
                        >
                          Review
                        </button>
                      )}
                    </div>
                  ))}
                  {person && (
                    <>
                      <p>
                        Refunds {money(person.refunds)} · Corrections{" "}
                        {money(person.corrections)}
                      </p>
                      <details>
                        <summary>
                          Payment ledger ({person.entries.length})
                        </summary>
                        {person.entries.map((p) => (
                          <div className="teamEvent" key={p.id}>
                            <span>{time(p.created)}</span>
                            <span>
                              #{p.id} · {p.kind} · {p.method}
                            </span>
                            <b>{money(p.amount)}</b>
                          </div>
                        ))}
                      </details>
                      <h3>Logged actions</h3>
                      <div className="cashTabs">
                        {["", ...Array.from(person.counts.keys()).sort()].map(
                          (k) => (
                            <button
                              key={k}
                              aria-pressed={action === k}
                              onClick={() => {
                                filter(k);
                                more(30);
                              }}
                            >
                              {k ? labels[k] || k : "All actions"} (
                              {k ? person.counts.get(k) : person.rows.length})
                            </button>
                          ),
                        )}
                      </div>
                      {!rows.length && <p>No actions logged in this period.</p>}
                      {rows.slice(0, limit).map((r) => {
                        const stay = d.rentals.find(
                          (s) => s.id === Number(r.rental),
                        );
                        return (
                          <div key={r.ref} className="teamEvent">
                            <div>
                              {time(r.created)}
                              <small>{r.category}</small>
                            </div>
                            <div>
                              <b>{labels[r.action] || r.action}</b>
                              {r.space && " · Space " + r.space}
                              <small>{r.summary}</small>
                              {r.reason}
                            </div>
                            {stay && (
                              <button onClick={() => show(stay)}>
                                {confirmationNumber(stay.id)}
                              </button>
                            )}
                          </div>
                        );
                      })}
                      {rows.length > limit && (
                        <button onClick={() => more(limit + 30)}>
                          Show more ({rows.length - limit} remaining)
                        </button>
                      )}
                    </>
                  )}
                </>
              )}{" "}
            </>
          )}
        </>
      )}
    </section>
  );
}
