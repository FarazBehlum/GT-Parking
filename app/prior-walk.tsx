import { useState, useRef, useEffect } from "react";
import { formatInTimeZone } from "date-fns-tz";
import { easternOptions } from "./backdate";
import {
  anniversary,
  calendarDate,
  calendarDays,
  dailyRate,
  day,
  money,
  time,
  zone,
} from "./model";

type PriorPayment = {
  day: string;
  amount: string;
  method: string;
  month: string;
};
const emptyPayment = (): PriorPayment => ({
  day: "",
  amount: "",
  method: "",
  month: "1",
});
const cents = (amount: string) => Math.round(Number(amount) * 100);

function monthCount(start: string, today: string) {
  const [y, m] = start.split("-").map(Number);
  const [year, month] = today.split("-").map(Number);
  const n = 12 * (year - y) + month - m;
  return n + Number(anniversary(start, n) <= today);
}

export function PriorWalk({
  busy,
  saveDraft,
  saveError,
  savedRows,
}: {
  busy: boolean;
  saveDraft: (form: HTMLFormElement) => void;
  saveError: string;
  savedRows: number;
}) {
  const [local, setLocal] = useState("");
  const [offset, setOffset] = useState("");
  const [plan, setPlan] = useState("");
  const [amount, setAmount] = useState("");
  const [departure, setDeparture] = useState("");
  const [payments, setPayments] = useState<PriorPayment[]>(() =>
    Array.from({ length: savedRows }, emptyPayment),
  );
  // Adding or removing a receipt changes the draft without firing a field change.
  const receiptFields = useRef<HTMLFieldSetElement>(null);
  const rowCount = useRef(savedRows);
  useEffect(() => {
    const form = receiptFields.current?.form;
    if (form && rowCount.current !== payments.length) {
      rowCount.current = payments.length;
      saveDraft(form);
    }
  }, [payments.length, saveDraft]);
  const [reason, setReason] = useState("");
  const now = new Date(),
    today = day(now);
  const options = easternOptions(local);
  const arrival =
    options.length === 1
      ? options[0]
      : options.find((t) => String(t) === offset);
  const error = !local
    ? ""
    : !options.length
      ? "That Eastern time does not exist. Choose another time."
      : arrival === undefined
        ? "Choose which occurrence of this time."
        : arrival >= now.getTime()
          ? "Check-in must be in the past."
          : "";
  const start = arrival !== undefined && !error ? local.slice(0, 10) : "";
  const monthly = plan === "monthly";
  const custom = plan === "custom";
  const daily = custom || plan === "standard";
  const months = monthly && start ? monthCount(start, today) : 0;
  const end = monthly
    ? months
      ? anniversary(start, months, -1)
      : ""
    : departure;
  const days =
    start && daily
      ? Math.max(
          1,
          calendarDays(start, end),
          Math.ceil((now.getTime() - arrival!) / 86400000),
        )
      : 0;
  const unit = plan === "standard" ? dailyRate * 100 : cents(amount);
  const total = unit * (daily ? days : monthly ? months : 1);
  const entries = payments.map((p) => ({
    ...p,
    month: monthly ? p.month : "1",
  }));
  const applied = new Map<string, number>();
  let paid = 0;
  for (const p of entries) {
    const value = cents(p.amount);
    paid += value;
    applied.set(p.month, (applied.get(p.month) || 0) + value);
  }
  const invoiceError =
    monthly && entries.some((p) => +p.month > months || !p.month)
      ? "Select an invoice for each payment."
      : monthly && [...applied.values()].some((n) => n > unit)
        ? "Prior payments exceed one of the monthly invoices."
        : paid > total
          ? "Prior payments exceed the stay total."
          : "";
  const valid =
    !!start &&
    !!plan &&
    total > 0 &&
    !invoiceError &&
    (monthly || !end || end >= today);
  const update = (index: number, patch: Partial<PriorPayment>) =>
    setPayments((rows) =>
      rows.map((row, i) => (i === index ? { ...row, ...patch } : row)),
    );
  const invoiceDates = Array.from({ length: months }, (_, i) =>
    anniversary(start, i),
  );

  return (
    <>
      <fieldset className="stayPrice">
        <legend>Original stay</legend>
        <label>
          Original check-in (Eastern time) *
          <input
            type="datetime-local"
            required
            data-draft="priorArrival"
            value={local}
            max={formatInTimeZone(now, zone, "yyyy-MM-dd'T'HH:mm")}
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
              data-draft="priorOffset"
              value={offset}
              onChange={(e) => setOffset(e.target.value)}
            >
              <option value="">Choose offset</option>
              {options.map((t) => (
                <option key={t} value={t}>
                  {formatInTimeZone(t, zone, "h:mm a XXX")}
                </option>
              ))}
            </select>
          </label>
        )}
        {error && <p role="alert">{error}</p>}
        {start && (
          <input
            type="hidden"
            name="actualArrival"
            value={new Date(arrival!).toISOString()}
          />
        )}
        <label>
          Parking rate *
          <select
            data-draft="ratePlan"
            required
            value={plan}
            onChange={(e) => {
              setPlan(e.target.value);
              setAmount("");
            }}
          >
            <option value="">Choose rate</option>
            <option value="monthly">Monthly</option>
            <option value="standard">Daily · {money(dailyRate)}</option>
            <option value="custom">Daily · Custom rate</option>
            <option value="fixed">Agreed total</option>
          </select>
        </label>
        <input
          type="hidden"
          name="ratePlan"
          value={custom ? "standard" : plan}
        />
        {custom && <input type="hidden" name="dailyRate" value={amount} />}
        {plan && plan !== "standard" && (
          <label>
            {monthly
              ? "Rate per month"
              : custom
                ? "Rate per day"
                : "Agreed stay total"}{" "}
            ($) *
            <input
              data-draft="priorRate"
              type="number"
              min="0.01"
              step="0.01"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </label>
        )}
        {monthly ? (
          <>
            <input type="hidden" name="monthlyRate" value={amount} />
            <input type="hidden" name="terms" value="advance" />
            <input type="hidden" name="departure" value={end} />
            {months > 0 && (
              <p>
                {months} monthly {months === 1 ? "invoice" : "invoices"} through{" "}
                {calendarDate(end)} at the same rate. Next renewal{" "}
                <strong>{calendarDate(anniversary(start, months))}</strong>.
              </p>
            )}
          </>
        ) : (
          plan && (
            <>
              <label>
                Planned departure (optional)
                <input
                  type="date"
                  name="departure"
                  min={today}
                  value={departure}
                  onChange={(e) => setDeparture(e.target.value)}
                />
              </label>
              <label>
                Payment terms
                <select name="terms">
                  <option value="departure">At departure</option>
                  <option value="advance">Advance</option>
                </select>
              </label>
              {daily && (
                <small>
                  {days} billable {days === 1 ? "day" : "days"} so far,
                  including any planned dates. Extra time is calculated at
                  checkout.
                </small>
              )}
            </>
          )
        )}
        <input type="hidden" name="price" value={(total / 100).toFixed(2)} />
      </fieldset>
      <fieldset ref={receiptFields} className="stayPrice priorPayments">
        <legend>Prior payments</legend>
        <small>
          Enter only payments received before today. Each counts on its original
          date and may require a recount for that day. Record today’s payments
          after check-in.
        </small>
        {payments.map((p, i) => (
          <div className="priorReceipt" key={i}>
            <strong>Payment {i + 1}</strong>
            {monthly && (
              <label>
                Monthly invoice *
                <select
                  required
                  data-draft="priorMonth"
                  value={+p.month <= months ? p.month : ""}
                  onChange={(e) => update(i, { month: e.target.value })}
                >
                  <option value="">Choose invoice</option>
                  {invoiceDates.map((d, n) => (
                    <option value={n + 1} key={d}>
                      {calendarDate(d)} · {money(unit / 100)}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              Payment date *
              <input
                type="date"
                data-draft="priorDay"
                required
                max={anniversary(today, 0, -1)}
                value={p.day}
                onChange={(e) => update(i, { day: e.target.value })}
              />
            </label>
            <label>
              Amount paid ($) *
              <input
                type="number"
                data-draft="priorAmount"
                required
                min="0.01"
                step="0.01"
                value={p.amount}
                onChange={(e) => update(i, { amount: e.target.value })}
              />
            </label>
            <label>
              Payment method *
              <select
                required
                data-draft="priorMethod"
                value={p.method}
                onChange={(e) => update(i, { method: e.target.value })}
              >
                <option value="">Choose method</option>
                <option>Cash</option>
                <option>Zelle</option>
                <option>Wire transfer</option>
                <option>Square</option>
                <option>Third-party site</option>
              </select>
            </label>
            <button
              type="button"
              onClick={() =>
                setPayments((rows) => rows.filter((_, n) => i !== n))
              }
            >
              Remove payment {i + 1}
            </button>
          </div>
        ))}
        <button
          type="button"
          onClick={() => {
            const next = invoiceDates.findIndex(
              (_, n) => (applied.get(String(n + 1)) || 0) < unit,
            );
            setPayments((rows) => [
              ...rows,
              { ...emptyPayment(), month: String(Math.max(0, next) + 1) },
            ]);
          }}
        >
          Add prior payment
        </button>
        <input
          type="hidden"
          name="priorPayments"
          value={JSON.stringify(entries)}
        />
      </fieldset>
      <label>
        Reason for backdating *
        <input
          name="reason"
          required
          maxLength={500}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </label>
      {start && plan && (
        <div className="stayPrice priorReview" role="status">
          <output>
            Stay total <strong>{money(total / 100)}</strong>
          </output>
          <output>
            Previously paid <strong>{money(paid / 100)}</strong>
          </output>
          <output>
            Balance due <strong>{money((total - paid) / 100)}</strong>
          </output>
          {invoiceError && <p role="alert">{invoiceError}</p>}
        </div>
      )}
      {valid && (
        <div className="extraDays">
          <label
            key={JSON.stringify([arrival, plan, end, unit, total, entries])}
          >
            <input type="checkbox" required name="confirmPrior" value="yes" />
            Confirm check-in on {time(new Date(arrival!).toISOString())} ET and
            a balance of {money((total - paid) / 100)}.
          </label>
        </div>
      )}
      {saveError && <p role="alert">{saveError}</p>}
      <button className="primary" disabled={busy || !valid || !reason.trim()}>
        {busy ? "Saving…" : "Confirm backdated check-in"}
      </button>
    </>
  );
}
