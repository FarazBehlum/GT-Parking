import { useState, useRef, type KeyboardEvent } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import {
  bookingNames,
  calendarDate,
  day,
  stamp,
  endOfStay,
  ledger,
  confirmationNumber,
  outDate,
  type Data,
  type Rental,
  type BookingWindow,
} from "./model";

function shift(date: string, days: number) {
  const value = new Date(date + "T00:00Z");
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}
type Selection = { id: number; from: string; to: string };

export function ReservationCalendar({
  d,
  show,
  choose,
}: {
  d: Data;
  show: (r: Rental) => void;
  choose: (id: number, dates: BookingWindow) => void;
}) {
  const today = day(new Date());
  const [requestedFirst, setFirst] = useState(today);
  const first = requestedFirst < today ? today : requestedFirst;
  const [length, setLength] = useState(7);
  const [filter, setFilter] = useState("all");
  const [space, setSpace] = useState("");
  const [pick, setPick] = useState<Selection>();
  const scroll = useRef<HTMLDivElement>(null);
  const { fits, live, late, customer } = ledger(d);
  const now = Date.now();
  const days = Array.from({ length }, (_, i) => {
    const date = shift(first, i);
    return {
      date,
      start: Math.max(now, Date.parse(stamp(date + "T00:00"))),
      end: endOfStay(date),
      label: new Date(date + "T12:00Z").toLocaleDateString("en-US", {
        weekday: "short",
        month: "short",
        day: "numeric",
        timeZone: "UTC",
      }),
    };
  });
  const intervals = live.map((r) => ({
    r,
    start: Date.parse(r.arrival),
    end:
      !r.departure || (r.state === "active" && late(r))
        ? Infinity
        : Date.parse(r.departure),
  }));
  const grid = d.spaces.map((s) => {
    const bookings = intervals.filter((b) => b.r.space === s.id);
    const cells = days.map(({ start, end }) =>
      bookings.filter((b) => b.start < end && b.end > start).map((b) => b.r),
    );
    return { s, cells };
  });
  const rows = grid.filter(
    ({ s, cells }) =>
      (!space || s.id === Number(space)) &&
      (filter === "all" ||
        (filter === "blocked"
          ? !!s.blocked
          : filter === "free"
            ? !s.blocked && cells.every((c) => !c.length)
            : cells.some((c) => c.some((r) => r.state === filter)))),
  );
  const valid =
    pick &&
    pick.from >= today &&
    pick.to >= pick.from &&
    fits(
      pick.id,
      Math.max(now, Date.parse(stamp(pick.from + "T00:00"))),
      endOfStay(pick.to),
    );
  function changeStart(date: string) {
    if (!date || date < today || date > "9999-12-15") return;
    setFirst(date);
    scroll.current?.scrollTo({ left: 0 });
  }
  function select(id: number, date: string) {
    if (pick?.id === id && pick.from === pick.to && date >= pick.from)
      setPick({ ...pick, to: date });
    else setPick({ id, from: date, to: date });
  }
  function book(walk = false) {
    if (pick && valid) {
      choose(pick.id, { arrival: walk ? null : pick.from, departure: pick.to });
      setPick(undefined);
    }
  }
  function navigate(e: KeyboardEvent<HTMLTableElement>) {
    const button = e.target as HTMLButtonElement;
    const cell = button.closest("td");
    if (
      !cell ||
      !["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight"].includes(e.key)
    )
      return;
    e.preventDefault();
    const tr = cell.parentElement as HTMLTableRowElement;
    const column = Number(cell.dataset.column);
    const vertical = e.key === "ArrowDown" || e.key === "ArrowUp";
    const target = vertical
      ? e.key === "ArrowDown"
        ? tr.nextElementSibling
        : tr.previousElementSibling
      : tr;
    const index = vertical
      ? column
      : e.key === "ArrowLeft"
        ? column - 1
        : column + cell.colSpan;
    const next = Array.from(target?.querySelectorAll("td") ?? []).find(
      (td) =>
        Number(td.dataset.column) <= index &&
        Number(td.dataset.column) + td.colSpan > index,
    );
    next?.querySelector("button")?.focus();
  }
  return (
    <section className="planner" aria-label="Reservation calendar">
      <div className="plannerTools">
        <div className="calNav">
          <button
            aria-label="Previous dates"
            disabled={first <= today}
            onClick={() =>
              changeStart(
                shift(first, -length) < today ? today : shift(first, -length),
              )
            }
          >
            <ChevronLeft size={17} />
          </button>
          <button onClick={() => changeStart(today)}>Today</button>
          <button
            aria-label="Next dates"
            onClick={() => changeStart(shift(first, length))}
          >
            <ChevronRight size={17} />
          </button>
        </div>
        <input
          aria-label="Calendar start date"
          type="date"
          min={today}
          max="9999-12-15"
          value={first}
          onChange={(e) => changeStart(e.target.value)}
        />
        <select
          aria-label="Calendar duration"
          value={length}
          onChange={(e) => {
            setLength(Number(e.target.value));
            scroll.current?.scrollTo({ left: 0 });
          }}
        >
          {[3, 7, 14].map((n) => (
            <option value={n} key={n}>
              {n} days
            </option>
          ))}
        </select>
        <span className="grow" />
        <input
          aria-label="Space number"
          type="search"
          inputMode="numeric"
          placeholder="Space #"
          value={space}
          onChange={(e) => {
            setSpace(e.target.value);
            setPick(undefined);
          }}
        />
        <select
          aria-label="Calendar filter"
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value);
            setPick(undefined);
          }}
        >
          <option value="all">All spaces</option>
          <option value="free">Free all dates</option>
          <option value="reserved">Reserved</option>
          <option value="active">Parked</option>
          <option value="blocked">Blocked</option>
        </select>
      </div>
      {pick ? (
        <div className="calPick">
          <b>Space {pick.id}</b>
          <label>
            Arrival
            <input
              type="date"
              min={today}
              value={pick.from}
              onChange={(e) => setPick({ ...pick, from: e.target.value })}
            />
          </label>
          <label>
            Departure
            <input
              type="date"
              min={pick.from || today}
              value={pick.to}
              onChange={(e) => setPick({ ...pick, to: e.target.value })}
            />
          </label>
          <button className="primary" disabled={!valid} onClick={() => book()}>
            Reserve
          </button>
          {pick.from === today && (
            <button disabled={!valid} onClick={() => book(true)}>
              Walk-in
            </button>
          )}
          <button aria-label="Clear dates" onClick={() => setPick(undefined)}>
            <X size={16} />
          </button>
          {!valid && (
            <span role="alert">
              Check the dates. The space must be free through departure.
            </span>
          )}
        </div>
      ) : (
        <div className="calHint">
          <strong>{rows.length} spaces</strong> Select a booking to edit it, or
          choose an open day to start a stay.
        </div>
      )}
      <div
        className="calScroll"
        ref={scroll}
        tabIndex={0}
        role="region"
        aria-label="Parking schedule"
      >
        <table onKeyDown={navigate} style={{ minWidth: 80 + length * 110 }}>
          <colgroup>
            <col style={{ width: 78 }} />
            {days.map((c) => (
              <col key={c.date} />
            ))}
          </colgroup>
          <thead>
            <tr>
              <th scope="col">Space</th>
              {days.map(({ date, label }, i) => (
                <th
                  key={date}
                  scope="col"
                  className={date === today ? "calToday" : ""}
                >
                  {label}
                  <small>
                    {
                      grid.filter(
                        ({ s, cells }) => !s.blocked && !cells[i].length,
                      ).length
                    }{" "}
                    free
                  </small>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ s, cells }) => (
              <tr key={s.id}>
                <th scope="row">#{s.id}</th>
                {s.blocked ? (
                  <td className="calBlock" colSpan={length}>
                    Blocked · {s.blocked}
                    {cells.some((c) => c.length) &&
                      " · Has a reservation in these dates"}
                  </td>
                ) : (
                  cells.map((list, i) => {
                    const date = days[i].date;
                    if (!list.length) {
                      const selected =
                        pick?.id === s.id &&
                        date >= pick.from &&
                        date <= pick.to;
                      return (
                        <td data-column={i} key={date}>
                          <button
                            aria-label={"Open space " + s.id + " on " + date}
                            className="calOpen"
                            aria-pressed={!!selected}
                            onClick={() => select(s.id, date)}
                          >
                            {selected ? "Selected" : "+"}
                          </button>
                        </td>
                      );
                    }
                    if (
                      i &&
                      list.length === 1 &&
                      cells[i - 1].length === 1 &&
                      cells[i - 1][0] === list[0]
                    )
                      return null;
                    let span = 1;
                    while (
                      list.length === 1 &&
                      cells[i + span]?.length === 1 &&
                      cells[i + span][0] === list[0]
                    )
                      span++;
                    return (
                      <td key={date} colSpan={span} data-column={i}>
                        {list.map((r) => {
                          const state =
                            r.state === "reserved"
                              ? r.lease_type
                                ? "Leased"
                                : "Reserved"
                              : late(r)
                                ? "Overdue"
                                : "Parked";
                          const details =
                            bookingNames(customer(r.customer), r).label +
                            " · " +
                            confirmationNumber(r.id) +
                            " · " +
                            state +
                            " · " +
                            calendarDate(day(r.checked_in || r.arrival)) +
                            " – " +
                            calendarDate(outDate(r));
                          return (
                            <button
                              key={r.id}
                              className={"calStay " + state}
                              title={details}
                              aria-label={details}
                              onClick={() => show(r)}
                            >
                              <b>
                                {bookingNames(customer(r.customer), r).label}
                              </b>
                              <small>
                                {state}
                                {!r.departure ? " · Open-ended" : ""}
                              </small>
                            </button>
                          );
                        })}
                      </td>
                    );
                  })
                )}
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p role="status">No spaces match the filters.</p>}
      </div>
    </section>
  );
}
