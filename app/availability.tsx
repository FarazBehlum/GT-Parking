import { useState, type FormEvent } from "react";
import { CalendarSearch } from "lucide-react";
import { type Data, type BookingWindow, ledger, stamp, time } from "./model";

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
  function reset() {
    setDates(undefined);
    setError("");
  }
  async function check(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const arrival = String(data.get("arrival")),
      departure = String(data.get("departure"));
    const a = Date.parse(stamp(arrival)),
      b = Date.parse(stamp(departure));
    if (a <= Date.now())
      return setError(
        "Choose a future arrival. For a walk-in now, use Parking map.",
      );
    if (b <= a) return setError("Departure must be after arrival.");
    setChecking(true);
    try {
      await refresh();
      setDates({ arrival, departure });
    } finally {
      setChecking(false);
    }
  }
  const { fits } = ledger(d);
  const start = dates ? Date.parse(stamp(dates.arrival)) : 0;
  const end = dates ? Date.parse(stamp(dates.departure)) : 0;
  const available = dates ? d.spaces.filter((s) => fits(s.id, start, end)) : [];
  return (
    <div className="availability">
      <section>
        <h2>Find a space</h2>
        <p>Enter the customer’s full stay in Pompano Beach time (Eastern).</p>
        <form onSubmit={check} onChange={reset} onReset={reset}>
          <label>
            Arrival
            <input
              name="arrival"
              type="datetime-local"
              required
              disabled={checking}
            />
          </label>
          <label>
            Departure
            <input
              name="departure"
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
            {available.length} {available.length === 1 ? "space" : "spaces"}{" "}
            available
          </h2>
          <p>
            {time(stamp(dates.arrival))} to {time(stamp(dates.departure))} ET
          </p>
          {start <= Date.now() ? (
            <p role="alert">The arrival time has passed. Choose a new time.</p>
          ) : available.length ? (
            <>
              <p>
                Select a space to reserve it. Availability is based on scheduled
                departures and checked again when you save.
              </p>
              <div className="availableGrid">
                {available.map((s) => (
                  <button
                    key={s.id}
                    aria-label={"Reserve space " + s.id}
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
