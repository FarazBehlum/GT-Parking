import { ReservationNames } from "./editors";
import { DuplicateWarning } from "./desk";
import { useState } from "react";
import {
  call,
  calendarDays,
  dailyRate,
  dailyTotal,
  day,
  endOfStay,
  ledger,
  money,
  stamp,
  confirmationNumber,
  type Data,
  type Person,
  type Rental,
} from "./model";

export function GroupBooking({
  d,
  company,
  show,
  documents,
  back,
  reload,
}: {
  d: Data;
  company: Person;
  show: (r: Rental) => void;
  documents: (r: Rental) => void;
  back: () => void;
  reload: () => Promise<void>;
}) {
  const today = day(new Date());
  const [arrival, setArrival] = useState(today),
    [departure, setDeparture] = useState(today);
  const [units, setUnits] = useState<Record<number, number>>({});
  const [plan, setPlan] = useState("standard"),
    [monthly, setMonthly] = useState(""),
    [customRate, setCustomRate] = useState(""),
    [leaseTotal, setLeaseTotal] = useState("");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [saved, setSaved] = useState<number[]>([]);
  const days = calendarDays(arrival, departure);
  const lease = plan === "lease";
  const custom = plan === "custom";
  const price =
    plan === "monthly"
      ? Number(monthly)
      : lease
        ? Number(leaseTotal)
        : dailyTotal(days, custom ? Number(customRate) : dailyRate);
  const { fits } = ledger(d);
  const start = days
    ? Math.max(Date.now(), Date.parse(stamp(arrival + "T00:00")))
    : 0;
  const end = days ? endOfStay(departure) : 0;
  const available =
    days && arrival >= today
      ? d.spaces.filter((s) => fits(s.id, start, end)).map((s) => s.id)
      : [];
  const spaces = Object.keys(units).map(Number);
  const conflict = spaces.some((n) => !available.includes(n));
  const fleet = d.vehicles.filter((v) => v.customer === company.id);
  function toggle(n: number) {
    const copy = { ...units };
    if (n in copy) delete copy[n];
    else copy[n] = 0;
    setUnits(copy);
  }
  return (
    <>
      <div className="accountBar">
        <strong>{company.name}</strong>
        <span className="grow" />
        <button disabled={busy} onClick={back}>
          Back to profile
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {saved.length ? (
        <>
          <h3 role="status">
            {saved.length} {lease ? "leases" : "reservations"} saved
          </h3>
          {(() => {
            const first = d.rentals.find((r) => r.id === saved[0]);
            return (
              first && (
                <button className="primary" onClick={() => documents(first)}>
                  Group invoice and link
                </button>
              )
            );
          })()}
          {saved.map((id) => {
            const stay = d.rentals.find((r) => r.id === id);
            return (
              <button
                key={id}
                className="row"
                disabled={!stay}
                onClick={() => stay && show(stay)}
              >
                Space {stay?.space} · {confirmationNumber(id)}
              </button>
            );
          })}
        </>
      ) : (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (busy || conflict || spaces.length < 2) return;
            const data = new FormData(e.currentTarget);
            setBusy(true);
            setError("");
            try {
              const result = await call("groupReserve", {
                customer: company.id,
                bookingName: String(data.get("bookingName")).trim(),
                arrivalDate: arrival,
                departureDate: departure,
                ratePlan: custom ? "standard" : plan,
                ...(custom && { dailyRate: customRate }),
                price,
                terms:
                  plan === "monthly" ? "advance" : String(data.get("terms")),
                notes: String(data.get("notes")).trim(),
                units: JSON.stringify(
                  spaces.map((space) => ({
                    space,
                    vehicle: units[space] || null,
                  })),
                ),
              });
              setSaved(result.rentals);
            } catch (e) {
              setError((e as Error).message);
            } finally {
              try {
                await reload();
              } catch {
                setError(
                  "Could not refresh availability. Reopen the account to check the reservations.",
                );
              }
              setBusy(false);
            }
          }}
        >
          <fieldset disabled={busy} className="groupFields">
            <ReservationNames person={company} />
            <div className="historyFilters">
              <label>
                {lease ? "Lease starts" : "Arrival"}
                <input
                  type="date"
                  min={today}
                  required
                  value={arrival}
                  onChange={(e) => {
                    setArrival(e.target.value);
                    if (e.target.value > departure)
                      setDeparture(e.target.value);
                  }}
                />
              </label>
              <label>
                {lease ? "Lease ends" : "Departure"}
                <input
                  type="date"
                  required
                  min={arrival}
                  value={departure}
                  onChange={(e) => setDeparture(e.target.value)}
                />
              </label>
            </div>
            <h3>Choose at least two spaces</h3>
            <small role="status">
              {available.length} available · {spaces.length} selected · Held
              through departure day
            </small>
            <div className="groupGrid">
              {available.map((n) => (
                <button
                  type="button"
                  key={n}
                  aria-pressed={n in units}
                  onClick={() => toggle(n)}
                >
                  {n}
                </button>
              ))}
            </div>
            {conflict && (
              <p role="alert">Remove unavailable spaces or change the dates.</p>
            )}
            {spaces.map((n) => (
              <div className="accountBar" key={n}>
                <strong>#{n}</strong>
                {available.includes(n) ? (
                  <select
                    aria-label={"Vehicle for space " + n}
                    value={units[n]}
                    onChange={(e) =>
                      setUnits({ ...units, [n]: Number(e.target.value) })
                    }
                  >
                    <option value={0}>Assign vehicle later</option>
                    {fleet.map((v) => (
                      <option
                        key={v.id}
                        value={v.id}
                        disabled={
                          units[n] !== v.id &&
                          Object.values(units).includes(v.id)
                        }
                      >
                        {[v.plate, v.unit, v.trailer]
                          .filter(Boolean)
                          .join(" · ")}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span>Unavailable</span>
                )}
                <button type="button" onClick={() => toggle(n)}>
                  Remove
                </button>
              </div>
            ))}
            <label>
              Rate per space
              <select value={plan} onChange={(e) => setPlan(e.target.value)}>
                <option value="standard">Daily · {money(dailyRate)}</option>
                <option value="custom">Daily · Custom rate</option>
                <option value="monthly">Monthly agreement</option>
                <option value="lease">Fixed-term lease</option>
              </select>
            </label>
            {lease && (
              <>
                <label>
                  Full lease amount per space
                  <input
                    required
                    type="number"
                    min="0.01"
                    step="0.01"
                    inputMode="decimal"
                    value={leaseTotal}
                    onChange={(e) => setLeaseTotal(e.target.value)}
                  />
                </label>
                <small>
                  One agreed total for each space. Every space stays leased
                  through the departure date, including days a truck is away.
                </small>
              </>
            )}
            {custom && (
              <label>
                Rate per day for each space ($)
                <input
                  required
                  type="number"
                  min="0.01"
                  step="0.01"
                  inputMode="decimal"
                  value={customRate}
                  onChange={(e) => setCustomRate(e.target.value)}
                />
              </label>
            )}
            {plan === "monthly" && (
              <label>
                Agreed total per space
                <input
                  required
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={monthly}
                  onChange={(e) => setMonthly(e.target.value)}
                />
              </label>
            )}
            {plan === "monthly" ? (
              <small>
                Monthly payments are due in advance. Staff confirm each renewal.
              </small>
            ) : (
              <label>
                Payment due
                <select name="terms">
                  <option value="advance">In advance</option>
                  <option value="departure">
                    {lease ? "At the end of the term" : "On departure"}
                  </option>
                </select>
              </label>
            )}
            <DuplicateWarning
              d={d}
              account={company.id}
              arrival={arrival}
              departure={departure}
            />
            <label>
              Notes for all stays
              <textarea name="notes" />
            </label>
            <p>
              {custom &&
                price > 0 &&
                `${days} ${days === 1 ? "day" : "days"} × ${money(Number(customRate))} = `}
              {money(price)} per space ·{" "}
              <strong>{money(price * spaces.length)} total</strong>
            </p>
            <button
              className="primary"
              disabled={conflict || spaces.length < 2 || !days || !price}
            >
              {lease ? "Lease" : "Reserve"} {spaces.length} spaces
            </button>
          </fieldset>
        </form>
      )}
    </>
  );
}
