import { useState } from "react";
import {
  type Data,
  type Rental,
  anniversary,
  billingPeriods,
  bookingNames,
  calendarDate,
  contractStart,
  confirmationNumber,
  day,
  endOfStay,
  installmentBalance,
  invoiceNumber,
  ledger,
  money,
  outDate,
} from "./model";

export const contract = (r: Rental) =>
  !!r.lease_type || r.rate_plan === "monthly";
const recurring = (r: Rental) => !r.lease_type && r.rate_plan === "monthly";
const next = (r: Rental) =>
  anniversary(contractStart(r), billingPeriods(r).length);
const toCents = (v: number) => Math.round(v * 100);

export function Contracts({
  d,
  show,
  match,
  book,
}: {
  d: Data;
  show: (r: Rental) => void;
  match: (r: Rental) => boolean;
  book: (plan: "monthly" | "lease") => void;
}) {
  const [filter, setFilter] = useState("open");
  const today = day(new Date()),
    soon = anniversary(today, 0, 7);
  const { customer, vehicle, balance } = ledger(d);
  const rows = d.rentals
    .filter((r) => contract(r) && r.state !== "cancelled" && match(r))
    .map((r) => {
      const periods = billingPeriods(r),
        unpaid = periods.filter((_, i) => installmentBalance(d, r, i) > 0);
      const due = unpaid[0]?.due,
        limit = recurring(r) ? next(r) : outDate(r);
      return {
        r,
        due,
        limit,
        open: r.state !== "closed",
        rate: periods.at(-1)!.amount,
        owed: balance(r),
        overdue: !!due && due < today,
      };
    })
    .sort((a, b) => (a.due || a.limit).localeCompare(b.due || b.limit));
  const options: [string, string, typeof rows][] = [
    ["open", "Current", rows.filter((x) => x.open)],
    ["soon", "Next 7 days", rows.filter((x) => x.open && x.limit <= soon)],
    ["due", "Unpaid", rows.filter((x) => x.owed > 0)],
    ["late", "Past due", rows.filter((x) => x.overdue)],
    ["lease", "Leases", rows.filter((x) => x.open && x.r.lease_type)],
    ["closed", "Closed", rows.filter((x) => !x.open)],
  ];
  const visible = options.find(([key]) => key === filter)![2];
  return (
    <section className="contracts">
      <div className="deskTop">
        <div>
          <strong>
            {money(visible.reduce((n, x) => n + x.owed, 0))} outstanding
          </strong>
          <small>
            Across {visible.length} matching{" "}
            {visible.length === 1 ? "agreement" : "agreements"} · Eastern dates
          </small>
        </div>
        <div>
          <button className="primary" onClick={() => book("monthly")}>
            New monthly stay
          </button>{" "}
          <button onClick={() => book("lease")}>New lease</button>
        </div>
      </div>
      <div className="contractTabs">
        {options.map(([id, title, list]) => (
          <button
            key={id}
            aria-pressed={id === filter}
            onClick={() => setFilter(id)}
          >
            {title} ({list.length})
          </button>
        ))}
      </div>
      {!visible.length && (
        <p>
          No matching agreements. Use New monthly stay or New lease to start a
          booking.
        </p>
      )}
      {visible.map(({ r, due, limit, rate, owed, overdue, open }) => (
        <button key={r.id} className="contractRow" onClick={() => show(r)}>
          <span>
            <strong>
              #{r.space} · {bookingNames(customer(r.customer), r).label}
            </strong>
            <small>
              {confirmationNumber(r.id)} ·{" "}
              {vehicle(r.vehicle)?.plate || "Vehicle pending"}
            </small>
          </span>
          <span>
            {r.lease_type ? "Lease" : "Monthly"} · {money(rate)}
            <small>
              {r.state === "reserved" && r.lease_type ? "Held" : r.state}
            </small>
          </span>
          <span>
            {open
              ? (recurring(r) ? "Renew " : "Ends ") + calendarDate(limit)
              : "Closed"}
            <small>Started {calendarDate(contractStart(r))}</small>
          </span>
          <span className={overdue ? "deskLate" : ""}>
            <strong>{owed > 0 ? money(owed) : "Paid"}</strong>
            <small>
              {owed > 0
                ? (overdue ? "Past due " : "Due ") + calendarDate(due || "")
                : "No balance"}
            </small>
          </span>
        </button>
      ))}
    </section>
  );
}

export function ContractSummary({
  d,
  r,
  open,
  invoice,
}: {
  d: Data;
  r: Rental;
  open: (op: string) => void;
  invoice: (i: number) => void;
}) {
  const periods = billingPeriods(r),
    live = r.state === "active" || r.state === "reserved";
  return (
    <div className="contractSummary">
      <h3>{r.lease_type ? "Fixed-term lease" : "Monthly parking"}</h3>
      {r.lease_type && live && (
        <small>
          Held for the entire term. Individual visits are not tracked.
        </small>
      )}
      <p>
        {calendarDate(contractStart(r))} – {calendarDate(outDate(r))}
      </p>
      {recurring(r) && live && (
        <div className="deskTop">
          <strong>Next renewal · {calendarDate(next(r))}</strong>
          <button className="primary" onClick={() => open("renew")}>
            Renew month
          </button>
        </div>
      )}
      {periods.map((period, i) => {
        const amount = installmentBalance(d, r, i);
        return (
          <button className="periodRow" key={i} onClick={() => invoice(i)}>
            <span>
              {invoiceNumber(r.id, i)}
              <small>
                {calendarDate(period.start)} – {calendarDate(period.end)}
              </small>
            </span>
            <span
              className={
                amount > 0 && period.due && period.due < day(new Date())
                  ? "deskLate"
                  : ""
              }
            >
              {amount > 0 ? money(amount) : "Paid"}
              <small>
                {amount > 0
                  ? "Due " + calendarDate(period.due)
                  : "View invoice"}
              </small>
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function Renewal({ d, stay }: { d: Data; stay: Rental }) {
  const [r] = useState(stay);
  const previous = billingPeriods(r).at(-1)!.amount;
  const [amount, setAmount] = useState(String(previous));
  const start = next(r),
    end = anniversary(contractStart(r), billingPeriods(r).length + 1, -1);
  const changed = toCents(Number(amount)) !== toCents(previous);
  const conflict = !ledger(d).fits(
    r.space,
    Date.parse(r.arrival),
    endOfStay(end),
    r.id,
  );
  const error =
    stay.revision !== r.revision
      ? "Agreement changed. Reopen this stay."
      : outDate(r) > start ||
          outDate(r) <
            anniversary(contractStart(r), billingPeriods(r).length, -1)
        ? "Review the original agreement. Use Edit dates to confirm coverage through " +
          calendarDate(
            anniversary(contractStart(r), billingPeriods(r).length, -1),
          ) +
          " before renewing."
        : conflict
          ? "Space unavailable for the extension. Resolve the conflict before renewing."
          : "";
  return (
    <>
      <strong>
        {ledger(d).customer(r.customer).name} · Space {r.space}
      </strong>
      <p>
        {confirmationNumber(r.id)} · {calendarDate(start)} – {calendarDate(end)}
      </p>
      <input type="hidden" name="revision" value={r.revision} />
      <input type="hidden" name="arrivalDate" value={start} />
      <input type="hidden" name="departureDate" value={end} />
      <label>
        Renewal amount ($) *
        <input
          name="price"
          type="number"
          required
          min="0.01"
          step="0.01"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
      </label>
      {changed && (
        <label>
          Reason for rate change *
          <input name="reason" required pattern=".*\S.*" />
        </label>
      )}
      <p>
        New invoice due {calendarDate(start)} · {money(Number(amount))}
      </p>
      <p>
        Balance after renewal{" "}
        <strong>{money(ledger(d).balance(stay) + Number(amount))}</strong>
      </p>
      {error ? (
        <p role="alert">{error}</p>
      ) : (
        <label>
          <input type="checkbox" required /> Confirm coverage through{" "}
          {calendarDate(end)}. Previous payments stay on their invoices.
        </label>
      )}
      <button type="submit" className="primary" disabled={!!error}>
        Confirm renewal
      </button>
    </>
  );
}

export function InvoicePayment({ d, r }: { d: Data; r: Rental }) {
  const periods = billingPeriods(r);
  const [i, select] = useState(() =>
    Math.max(
      0,
      periods.findIndex((_, n) => installmentBalance(d, r, n) > 0),
    ),
  );
  const amount = installmentBalance(d, r, i);
  return (
    <>
      <label>
        Apply to invoice
        <select
          name="billingMonth"
          value={i + 1}
          onChange={(e) => select(Number(e.target.value) - 1)}
        >
          {periods.map((p, n) => {
            const due = installmentBalance(d, r, n);
            return (
              <option key={n} disabled={due <= 0} value={n + 1}>
                {invoiceNumber(r.id, n)} · {calendarDate(p.start)} ·{" "}
                {money(due)} due
              </option>
            );
          })}
        </select>
      </label>
      <label>
        Amount ($) *
        <input
          key={i}
          name="amount"
          type="number"
          min="0.01"
          max={amount}
          step="0.01"
          required
          defaultValue={amount}
        />
      </label>
    </>
  );
}
