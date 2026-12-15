import { useState, type FormEvent } from "react";
import { CalendarSearch } from "lucide-react";
import {
  type Data,
  type BookingWindow,
  ledger,
  stamp,
  time,
  day,
} from "./model";

function nextMidnight() {
  const tomorrow = new Date(day(new Date()) + "T00:00:00Z");
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  return tomorrow.toISOString().slice(0, 10) + "T00:00";
}

export function Availability({
  d,
  refresh,
  reserve,
}: {
  d: Data;
  refresh: () => Promise<void>;
  reserve: (space: number, dates: BookingWindow) => void;
}) {
  const [dates, setDates] = useState<BookingWindow>();
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(false);
  const [nowMode, setNowMode] = useState(false);
  const [until, setUntil] = useState("");
  function reset() {
    setDates(undefined);
    setError("");
  }
  async function search({ arrival, departure }: BookingWindow) {
    reset();
    const now = new Date();
    const today = day(now);
    if (arrival !== null) {
      const date = arrival.slice(0, 10);
      if (date < today)
        return setError("Choose today or a future arrival date.");
      if (
        date === today &&
        (arrival.length === 10 || Date.parse(stamp(arrival)) <= now.getTime())
      ) {
        arrival = null;
        setNowMode(true);
      } else if (arrival.length === 10) {
        return setError("Enter an arrival time for a future date.");
      }
    }
    const end = Date.parse(stamp(departure));
    if (end <= now.getTime())
      return setError("Choose a departure later than now (Eastern time).");
    if (arrival && end <= Date.parse(stamp(arrival)))
      return setError("Departure must be after arrival.");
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
    const clock = data.get("arrivalTime");
    void search({
      arrival: nowMode
        ? null
        : String(data.get("arrival")) + (clock ? "T" + clock : ""),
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
  const start = dates?.arrival ? Date.parse(stamp(dates.arrival)) : Date.now();
  const end = dates ? Date.parse(stamp(dates.departure)) : 0;
  const expired = dates && (immediate ? end <= start : start <= Date.now());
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
              const departure = nextMidnight();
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
            ? "Starting now in Pompano Beach. Departure defaults to midnight tonight. Change it to match the customer’s stay."
            : "Use Eastern time. For today, a blank or past arrival time starts the search now."}
        </p>
        <form onSubmit={check} onChange={reset} onReset={clear}>
          {!nowMode && (
            <>
              <label>
                Arrival date
                <input
                  name="arrival"
                  type="date"
                  required
                  disabled={checking}
                />
              </label>
              <label>
                Arrival time
                <input name="arrivalTime" type="time" disabled={checking} />
              </label>
            </>
          )}
          <label>
            Departure
            <input
              name="departure"
              value={until}
              onChange={(e) => setUntil(e.target.value)}
              type="datetime-local"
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
            {dates.arrival === null ? "Now" : time(stamp(dates.arrival))} to{" "}
            {time(stamp(dates.departure))} ET
          </p>
          {expired ? (
            <p role="alert">The selected time has passed. Choose a new time.</p>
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
