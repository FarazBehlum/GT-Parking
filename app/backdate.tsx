import { useState } from "react";
import { formatInTimeZone } from "date-fns-tz";
import {
  type Rental,
  confirmationNumber,
  money,
  stamp,
  time,
  zone,
} from "./model";

// A clock time can occur twice in November or be skipped in March.
export function easternOptions(local: string) {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(local)) return [];
  const base = Date.parse(stamp(local));
  return [base - 3600000, base, base + 3600000].filter(
    (t) => formatInTimeZone(t, zone, "yyyy-MM-dd'T'HH:mm") === local,
  );
}

export function BackdatedCheckout({
  r,
  customer,
  balance,
  lastReceipt,
  busy,
}: {
  r: Rental;
  customer: string;
  balance: number;
  lastReceipt: number;
  busy: boolean;
}) {
  const [local, setLocal] = useState("");
  const [reason, setReason] = useState("");
  const [offset, setOffset] = useState("");
  const entered = Date.parse(r.checked_in);
  const format = (t: number) => formatInTimeZone(t, zone, "yyyy-MM-dd'T'HH:mm");
  const options = easternOptions(local);
  const actual =
    options.length === 1
      ? options[0]
      : options.find((t) => String(t) === offset);
  const error = !local
    ? ""
    : !options.length
      ? "That Eastern time does not exist. Choose another time."
      : actual === undefined
        ? "Choose which occurrence of this time."
        : actual <= entered
          ? "Departure must be after check-in."
          : actual >= Date.now()
            ? "Departure must be in the past."
            : "";
  const days =
    actual &&
    (r.rate_plan === "standard" || r.rate_plan === "credit") &&
    r.daily_rate &&
    r.billed_days
      ? Math.max(0, Math.ceil((actual - entered) / 86400000) - r.billed_days)
      : 0;
  const extra = days * (r.daily_rate || 0);
  const valid = !!actual && !error;
  return (
    <>
      <strong>
        Space {r.space} · {customer}
      </strong>
      <p>
        {confirmationNumber(r.id)}
        <br />
        Checked in {time(r.checked_in)} ET
      </p>
      <label>
        Actual departure (Eastern time) *
        <input
          type="datetime-local"
          required
          value={local}
          max={format(Date.now())}
          onChange={(e) => {
            setLocal(e.target.value);
            setOffset("");
          }}
        />
      </label>
      {options.length > 1 && (
        <label>
          Time occurrence *
          <select
            required
            value={offset}
            onChange={(e) => setOffset(e.target.value)}
          >
            <option value="">Choose offset</option>
            {options.map((t) => (
              <option value={t} key={t}>
                {formatInTimeZone(t, zone, "h:mm a XXX")}
              </option>
            ))}
          </select>
        </label>
      )}
      {error && <p role="alert">{error}</p>}
      <label>
        Reason for backdating *
        <textarea
          required
          rows={2}
          maxLength={500}
          value={reason}
          name="reason"
          onChange={(e) => setReason(e.target.value)}
        />
      </label>
      {valid && (
        <div className="extraDays" role="status">
          <strong>
            {days} extra {days === 1 ? "day" : "days"} · +{money(extra)}
          </strong>
          <span>
            Agreed amount {money(r.price)} · Revised amount{" "}
            {money(r.price + extra)}
          </span>
          <strong>Balance after checkout {money(balance + extra)}</strong>
          <small>
            Space {r.space} will reopen. Payments and discounts stay unchanged.
          </small>
          <input
            type="hidden"
            name="actualCheckout"
            value={new Date(actual!).toISOString()}
          />
          <input type="hidden" name="revision" value={r.revision} />
          <input type="hidden" name="lastReceipt" value={lastReceipt} />
          <input type="hidden" name="confirmExtraDays" value={days} />
          <label key={[actual, r.revision, lastReceipt, days].join(":")}>
            <input
              type="checkbox"
              name="confirmBackdate"
              required
              value="yes"
            />{" "}
            Confirm departure {time(new Date(actual!).toISOString())} ET
          </label>
        </div>
      )}
      <button className="primary" disabled={!valid || !reason.trim() || busy}>
        {busy ? "Saving…" : "Confirm backdated checkout"}
      </button>
    </>
  );
}
