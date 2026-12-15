import { useState, type FormEvent } from "react";
import { CalendarSearch } from "lucide-react";
import {
  type Data,
  type BookingWindow,
  ledger,
  stamp,
  calendarDate,
  endOfStay,
  day,
} from "./model";

export function Availability({
  d,
  initial,
  refresh,
  reserve,
}: {
  d: Data;
  initial?: BookingWindow;
  refresh: () => Promise<void>;
  reserve: (space: number, dates: BookingWindow) => void;
}) {
  const [dates, setDates] = useState<BookingWindow | undefined>(initial);
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(false);
  const [nowMode, setNowMode] = useState(false);
  const [until, setUntil] = useState(initial?.departure || "");
  function reset() {
    setDates(undefined);
    setError("");
  }
  async function search({ arrival, departure }: BookingWindow) {
    reset();
    const today = day(new Date());
    if (arrival && arrival < today)
      return setError("Choose today or a future arrival date.");
    if (departure < (arrival || today))
      return setError("Departure cannot be before arrival.");
    setChecking(true);
    try {
      await refresh();
      setDates({ arrival, departure });
    } finally {
      setChecking(false);
    }
  }
  function check(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void search({
      arrival: nowMode ? null : String(data.get("arrival")),
      departure: until,
    });
  }
  function clear() {
    reset();
    setNowMode(false);
    setUntil("");
  }
  const { fits } = ledger(d);
  const immediate = dates?.arrival === null;
  const today = day(new Date());
  const start = dates?.arrival
    ? Math.max(Date.now(), Date.parse(stamp(dates.arrival + "T00:00")))
    : Date.now();
  const end = dates ? endOfStay(dates.departure) : 0;
  const expired = dates && (dates.arrival || dates.departure) < today;
  const available =
    dates && !expired
      ? d.spaces.filter((s) => fits(s.id, start, end, undefined, immediate))
      : [];
  return (
    <div className="availability">
      <section>
        <h2>Find a space</h2>
        <div className="availabilityMode">
          <button
            type="button"
            aria-pressed={nowMode}
            disabled={checking}
            onClick={() => {
              const departure = day(new Date());
              setNowMode(true);
              setUntil(departure);
              void search({ arrival: null, departure });
            }}
          >
            Today
          </button>
          <button
            type="button"
            aria-pressed={!nowMode}
            disabled={checking}
            onClick={clear}
          >
            Scheduled arrival
          </button>
        </div>
        <p>
          {nowMode
            ? "Check in a walk-in today."
            : "Choose the customer's arrival and departure dates."}{" "}
          Spaces are held through the departure date unless checked out earlier.
        </p>
        <form onSubmit={check} onChange={reset} onReset={clear}>
          {!nowMode && (
            <>
              <label>
                Arrival date
                <input
                  name="arrival"
                  defaultValue={initial?.arrival || ""}
                  type="date"
                  required
                  disabled={checking}
                />
              </label>
            </>
          )}
          <label>
            Departure date
            <input
              name="departure"
              value={until}
              onChange={(e) => setUntil(e.target.value)}
              type="date"
              required
              disabled={checking}
            />
          </label>
          <button className="primary" disabled={checking}>
            <CalendarSearch size={18} />
            {checking ? "Checking…" : "Find spaces"}
          </button>
          <button type="reset" disabled={checking}>
            Clear
          </button>
        </form>
        {error && <p role="alert">{error}</p>}
      </section>
      {dates && (
        <section className="dateResults">
          <h2 role="status">
            {expired
              ? "Update your search"
              : available.length +
                (available.length === 1
                  ? " space available"
                  : " spaces available")}
          </h2>
          <p>
            {calendarDate(dates.arrival || today)} through{" "}
            {calendarDate(dates.departure)}
          </p>
          {expired ? (
            <p role="alert">The selected date has passed. Choose a new date.</p>
          ) : available.length ? (
            <>
              <p>
                Select a space to {immediate ? "check in now" : "reserve it"}.
                Availability is based on scheduled departures and checked again
                when you save.
              </p>
              <div className="availableGrid">
                {available.map((s) => (
                  <button
                    key={s.id}
                    aria-label={
                      (immediate ? "Check in space " : "Reserve space ") + s.id
                    }
                    onClick={() => reserve(s.id, dates)}
                  >
                    #{s.id}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <p>No space is free for the entire stay. Try different dates.</p>
          )}
        </section>
      )}
    </div>
  );
}
