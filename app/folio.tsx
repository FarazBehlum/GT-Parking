import { useState, type ReactNode } from "react";
import {
  type Data,
  type Rental,
  type Payment,
  type Charge,
  day,
  calendarDate,
  money,
  ledger,
  bookingNames,
  billingPeriods,
  installmentBalance,
  discountTotal,
  chargeTotal,
  type Discount,
  invoiceNumber,
  confirmationNumber,
  sum,
  time,
  call,
  siteMethod,
  countedMethods,
  paymentMethods,
} from "./model";

export function ExtraDays({
  r,
  checkout = false,
}: {
  r: Rental;
  checkout?: boolean;
}) {
  if (
    r.state !== "active" ||
    !r.daily_rate ||
    !r.checked_in ||
    !r.billed_days ||
    r.lease_type ||
    r.rate_plan === "monthly"
  )
    return null;
  const days = r.extra_days || 0;
  const cutoff = time(
    new Date(Date.parse(r.checked_in) + 86400000 * r.billed_days).toISOString(),
  );
  const extra = days * r.daily_rate;
  if (!days)
    return (
      <small>
        Current rate covers parking through {cutoff} ET. Each additional 24-hour
        period costs {money(r.daily_rate)} once started.
      </small>
    );
  return (
    <div className="extraDays" role="status">
      <strong>
        {days} extra {days === 1 ? "day" : "days"} × {money(r.daily_rate)} · +
        {money(extra)}
      </strong>
      <small>
        Checked in {time(r.checked_in)} ET. The {r.billed_days}-day window ended{" "}
        {cutoff} ET.
      </small>
      {checkout ? (
        <>
          <input type="hidden" name="revision" value={r.revision} />
          <label key={r.revision + ":" + days}>
            <input
              type="checkbox"
              required
              name="confirmExtraDays"
              value={days}
            />{" "}
            Add {money(extra)} at checkout
          </label>
        </>
      ) : (
        <small>Review and confirm the additional charge at checkout.</small>
      )}
    </div>
  );
}

type Props = {
  d: Data;
  reload: () => Promise<void>;
  show: (r: Rental) => void;
  dates: ReactNode;
  payments: Payment[];
  match: (r: Rental) => boolean;
  query: string;
  render: (p: Payment[]) => ReactNode;
};
const latest = (rows: Payment[]) => rows.reduce((n, p) => Math.max(n, p.id), 0);
const byMethod = (rows: Payment[], method: string) =>
  sum(rows.filter((p) => p.method === method));
const difference = (a: number, b: number) => Math.round((a - b) * 100) / 100;

export function PaymentsDesk(props: Props) {
  const { d, payments, match, dates, render, query } = props;
  const [tab, setTab] = useState("Receipts");
  const [date, select] = useState(() => day(new Date()));
  const matching = new Set(d.rentals.filter(match).map((r) => r.id));
  const rows = payments.filter((p) => matching.has(p.rental));
  const today = day(new Date());
  const daily = d.payments.filter((p) => day(p.created) === date);
  const counted = daily.filter((p) => p.method !== siteMethod);
  const onSite = daily.filter((p) => p.method === siteMethod);
  const closes = (d.closes || []).filter((c) => c.business_day === date);
  const closed = closes[0]?.last_receipt === latest(counted);
  const latestByDay = new Map<string, number>();
  for (const p of d.payments) {
    if (p.method === siteMethod) continue;
    const key = day(p.created);
    latestByDay.set(key, Math.max(p.id, latestByDay.get(key) || 0));
  }
  const pendingDays = [...latestByDay]
    .filter(
      ([key, id]) =>
        key !== date &&
        key <= today &&
        !d.closes?.some((c) => c.business_day === key && c.last_receipt === id),
    )
    .map(([key]) => key)
    .sort()
    .reverse();
  return (
    <>
      <div className="cashTabs">
        {["Receipts", "Outstanding", "Daily close"].map((name) => (
          <button
            key={name}
            aria-pressed={tab === name}
            onClick={() => setTab(name)}
          >
            {name}
          </button>
        ))}
      </div>
      {tab === "Receipts" ? (
        <>
          {dates}
          <section>
            <h2>Net receipts {money(sum(rows))}</h2>
            <div className="folioSummary">
              {paymentMethods.map((m) => (
                <p key={m}>
                  {m} <b>{money(byMethod(rows, m))}</b>
                </p>
              ))}
            </div>
            {rows.length ? (
              render(rows)
            ) : (
              <p>No matching receipts in this period.</p>
            )}
          </section>
        </>
      ) : tab === "Outstanding" ? (
        <Outstanding {...props} />
      ) : (
        <section>
          <div className="inline">
            <label>
              Business day · Eastern
              <input
                type="date"
                value={date}
                max={today}
                onChange={(e) => select(e.target.value)}
              />
            </label>
            <b>
              {closed
                ? "Closed"
                : closes.length
                  ? "New receipts · recount needed"
                  : "Open"}
            </b>
          </div>
          {pendingDays.length > 0 && (
            <label>
              Other days with unreconciled receipts
              <select
                value=""
                onChange={(e) => {
                  if (e.target.value) select(e.target.value);
                }}
              >
                <option value="">Choose a day ({pendingDays.length})</option>
                {pendingDays.map((key) => (
                  <option key={key} value={key}>
                    {calendarDate(key)}
                    {d.closes?.some((c) => c.business_day === key)
                      ? " · Recount"
                      : ""}
                  </option>
                ))}
              </select>
            </label>
          )}
          <p>
            One shared count for all employees. Enter net collections after
            refunds and corrections. Exclude starting cash and expenses.
            {query && " Search filters do not apply here."}
          </p>
          {date && date <= today && (
            <>
              {!closed && (
                <Count
                  key={date}
                  date={date}
                  rows={counted}
                  scopeVersion={d.reportScope?.version}
                  reload={props.reload}
                />
              )}
              {closes.map((c, i) => (
                <div key={c.id} className="folioSummary">
                  <b>
                    {i === 0 && closed ? "Closed" : "Previous count"} ·{" "}
                    {d.employees.find((e) => e.id === c.employee)?.name} ·{" "}
                    {time(c.created)}
                  </b>
                  {countedMethods.map((m) => (
                    <p key={m}>
                      {m} · {money(c.counted[m] ?? 0)}
                      <small>
                        Expected {money(c.expected[m] ?? 0)} · Difference{" "}
                        {money(
                          difference(c.counted[m] ?? 0, c.expected[m] ?? 0),
                        )}
                      </small>
                    </p>
                  ))}
                  {c.explanation && <p>{c.explanation}</p>}
                </div>
              ))}
              {onSite.length > 0 && (
                <p>
                  {siteMethod} <b>{money(sum(onSite))}</b> · Paid to the site,
                  not counted here
                </p>
              )}
              <h3>Employee receipts · {money(sum(daily))}</h3>
              {d.employees.map((e) => {
                const list = daily.filter((p) => p.employee === e.id);
                return list.length ? (
                  <details key={e.id}>
                    <summary>
                      {e.name} · {list.length} entries · {money(sum(list))}
                      <small>
                        {paymentMethods
                          .map((m) => m + " " + money(byMethod(list, m)))
                          .join(" / ")}
                      </small>
                    </summary>
                    {render(list)}
                  </details>
                ) : null;
              })}
              {!daily.length && <p>No receipts recorded.</p>}
            </>
          )}
        </section>
      )}
    </>
  );
}

function Count({
  rows,
  scopeVersion,
  date,
  reload,
}: {
  rows: Payment[];
  scopeVersion?: number;
  date: string;
  reload: Props["reload"];
}) {
  const [values, set] = useState<Record<string, string>>({});
  const [error, fail] = useState("");
  const [busy, lock] = useState(false);
  const [snapshot, review] = useState(latest(rows));
  const changed = snapshot !== latest(rows);
  const delta = (m: string) => difference(Number(values[m]), byMethod(rows, m));
  const variance = countedMethods.some((m) => values[m] && delta(m) !== 0);
  return (
    <form
      className="countDay"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy || changed) return;
        const reason = String(
          new FormData(e.currentTarget).get("reason") || "",
        ).trim();
        lock(true);
        fail("");
        try {
          await call("closeDay", {
            day: date,
            lastReceipt: snapshot,
            ...(scopeVersion === undefined ? {} : { scopeVersion }),
            ...values,
            reason,
          });
          await reload();
        } catch (err) {
          fail((err as Error).message);
        } finally {
          lock(false);
        }
      }}
    >
      {countedMethods.map((m) => (
        <div className="countLine" key={m}>
          <span>
            <strong>{m}</strong>
            <small>Expected {money(byMethod(rows, m))}</small>
          </span>
          <label>
            Actual {m} ($)
            <input
              type="number"
              step="0.01"
              required
              value={values[m] ?? ""}
              onChange={(e) => set({ ...values, [m]: e.target.value })}
            />
          </label>
          <output>
            Difference <b>{values[m] ? money(delta(m)) : "—"}</b>
          </output>
        </div>
      ))}
      <label>
        Close notes {variance && "· explain the difference"}
        <input name="reason" required={variance} maxLength={500} />
      </label>
      {changed && (
        <button
          type="button"
          onClick={() => {
            set({});
            review(latest(rows));
          }}
        >
          Receipts changed · restart count
        </button>
      )}
      {error && <p role="alert">{error}</p>}
      <button className="primary" disabled={busy || changed}>
        Close day
      </button>
    </form>
  );
}

function Outstanding({ d, show, match }: Props) {
  const { customer } = ledger(d);
  const [filter, set] = useState("All balances");
  const [account, choose] = useState(0);
  const today = day(new Date());
  const entries = d.rentals
    .filter((r) => r.state !== "cancelled" && r.price != null && match(r))
    .flatMap((r) =>
      billingPeriods(r).map((period, i) => {
        const due =
          r.checked_out && r.terms === "departure" && !r.months?.length
            ? day(r.checked_out)
            : period.due;
        return {
          r,
          i,
          due,
          amount: installmentBalance(d, r, i),
          monthly: r.rate_plan === "monthly",
          status: !due
            ? "No deadline"
            : due < today
              ? "Overdue"
              : due === today
                ? "Due today"
                : "Upcoming",
        };
      }),
    )
    .filter((x) => x.amount > 0)
    .sort((a, b) => (a.due || "9999").localeCompare(b.due || "9999"));
  const list = entries.filter(
    (x) =>
      (!account || x.r.customer === account) &&
      (filter === "All balances" ||
        filter === x.status ||
        (filter === "Monthly" && x.monthly)),
  );
  const pending = d.rentals.filter(
    (r) =>
      r.state !== "cancelled" &&
      r.price == null &&
      match(r) &&
      (!account || r.customer === account),
  );
  return (
    <section>
      <div className="inline">
        <label>
          Show
          <select value={filter} onChange={(e) => set(e.target.value)}>
            {[
              "All balances",
              "Overdue",
              "Due today",
              "Upcoming",
              "Monthly",
            ].map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        <label>
          Customer
          <select
            value={account}
            onChange={(e) => choose(Number(e.target.value))}
          >
            <option value={0}>All customers</option>
            {Array.from(new Set(entries.map((x) => x.r.customer))).map((id) => (
              <option key={id} value={id}>
                {customer(id).name}
              </option>
            ))}
          </select>
        </label>
        {!!account && !!list.length && (
          <button onClick={() => window.print()}>Print statement</button>
        )}
      </div>
      <div className="statement">
        <h2>
          {account ? customer(account).name + " · " : ""}Outstanding{" "}
          {money(sum(list))}
        </h2>
        <p>
          GT Parking · {calendarDate(today)} · {filter} · {list.length} open
          invoices
        </p>
        {list.map(({ r, i, due, amount, status }) => {
          const person = customer(r.customer),
            number = invoiceNumber(r.id, i),
            ref = confirmationNumber(r.id);
          const message = encodeURIComponent(
            "GT Parking · " +
              ref +
              " · " +
              number +
              " has a remaining balance of " +
              money(amount) +
              (due ? " due " + calendarDate(due) : "") +
              ". Please call (864) 524-8244 with any questions. Thank you.",
          );
          const phone = person.phone?.replace(/[^+0-9]/g, "");
          return (
            <div key={number} className="row">
              <button onClick={() => show(r)}>
                {bookingNames(person, r).label} · #{r.space}
                <small>
                  {ref} · {number}
                </small>
              </button>
              <span>
                {status} {due && calendarDate(due)}
                <small>
                  {r.state} · {r.rate_plan || "Parking"}
                </small>
              </span>
              <b>{money(amount)}</b>
              {phone && (
                <a href={"sms:" + phone + "?body=" + message}>Draft text</a>
              )}
              {person.email && (
                <a
                  href={
                    "mailto:" +
                    encodeURIComponent(person.email) +
                    "?subject=GT%20Parking%20" +
                    number +
                    "&body=" +
                    message
                  }
                >
                  Draft email
                </a>
              )}
            </div>
          );
        })}
      </div>
      {pending.length > 0 && (
        <>
          <h3>Price pending · excluded from total</h3>
          {pending.map((r) => (
            <button key={r.id} onClick={() => show(r)}>
              #{r.space} · {confirmationNumber(r.id)}
            </button>
          ))}
        </>
      )}
    </section>
  );
}

export function DiscountPanel({
  r,
  d,
  reload,
}: {
  r: Rental;
  d: Data;
  reload: () => Promise<void>;
}) {
  const [mode, setMode] = useState<{ original?: Discount; revision: string }>();
  const [index, select] = useState(0);
  const [value, change] = useState("");
  const [reason, explain] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, note] = useState("");
  const [error, warn] = useState("");
  const entries = r.discounts || [];
  const periods = billingPeriods(r);
  const open = periods.findIndex((_, i) => installmentBalance(d, r, i) > 0);
  const active = r.price != null && r.state !== "cancelled";
  const original = mode?.original;
  function start(item?: Discount) {
    select(item ? item.month - 1 : open);
    change("");
    explain("");
    note("");
    warn("");
    setMode({ original: item, revision: r.revision });
  }
  const due = periods[index] ? installmentBalance(d, r, index) : 0;
  const amount = original ? -original.amount : Number(value);
  const valid =
    original ||
    (amount > 0 && amount <= due && /^\d+(\.\d{1,2})?$/.test(value));
  const stale = mode && r.revision !== mode.revision;
  if (!entries.length && (!active || open < 0) && !message && !mode)
    return null;
  return (
    <section className="discountPanel" aria-label="Folio discounts">
      {entries.length > 0 && (
        <details>
          <summary>Discounts · {money(discountTotal(r))}</summary>
          {entries
            .slice()
            .reverse()
            .map((item) => {
              const reversed = entries.some((x) => x.original === item.id);
              return (
                <div className="discountEntry" key={item.id}>
                  <strong>
                    {item.original
                      ? "Reversal"
                      : reversed
                        ? "Reversed discount"
                        : "Discount"}{" "}
                    · {money(Math.abs(item.amount))}
                  </strong>
                  <small>
                    {invoiceNumber(r.id, item.month - 1)} · {item.actor} ·{" "}
                    {time(item.created)}
                  </small>
                  <span>{item.reason}</span>
                  {active && !mode && !item.original && !reversed && (
                    <button type="button" onClick={() => start(item)}>
                      Reverse discount
                    </button>
                  )}
                </div>
              );
            })}
        </details>
      )}
      {message && <p role="status">{message}</p>}
      {!mode && active && open >= 0 && (
        <button type="button" onClick={() => start()}>
          Apply Discount
        </button>
      )}
      {mode && (
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            if (!valid || busy || stale || !reason.trim()) return;
            setBusy(true);
            warn("");
            try {
              await call(original ? "reverseDiscount" : "discount", {
                rental: r.id,
                revision: mode.revision,
                reason: reason.trim(),
                ...(original
                  ? { original: original.id }
                  : { month: index + 1, amount: value }),
              });
              await reload();
              setMode(undefined);
              note(
                original
                  ? "Discount reversed."
                  : money(amount) + " discount applied.",
              );
            } catch (e) {
              warn((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <strong>
            {original
              ? "Reverse " + money(original.amount) + " discount"
              : "Apply Discount"}
          </strong>
          {!original && periods.length > 1 ? (
            <label>
              Invoice
              <select
                value={index}
                disabled={busy}
                onChange={(e) => {
                  select(Number(e.target.value));
                  change("");
                }}
              >
                {periods.map((period, i) => (
                  <option
                    key={i}
                    value={i}
                    disabled={installmentBalance(d, r, i) <= 0}
                  >
                    {invoiceNumber(r.id, i)} · {calendarDate(period.start)} ·{" "}
                    {money(installmentBalance(d, r, i))} due
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <small>
              {invoiceNumber(r.id, index)} · {money(due)} due
            </small>
          )}
          {!original && (
            <label>
              Discount amount ($)
              <input
                autoFocus
                type="number"
                inputMode="decimal"
                min="0.01"
                step="0.01"
                max={due}
                required
                disabled={busy}
                value={value}
                onChange={(e) => change(e.target.value)}
              />
            </label>
          )}
          <label>
            {original ? "Reason for reversal" : "Reason for discount"}
            <input
              autoFocus={!!original}
              required
              maxLength={300}
              disabled={busy}
              value={reason}
              onChange={(e) => explain(e.target.value)}
            />
          </label>
          <output aria-live="polite">
            {valid
              ? "New invoice balance " + money(due - amount)
              : "Enter up to " + money(due)}
          </output>
          <small>
            {original
              ? "The amount will be added back to this invoice."
              : "The agreed rate and payment history will stay the same."}
          </small>
          {(stale || error) && (
            <p role="alert">
              {stale
                ? "Stay changed. Cancel and review the current balance."
                : error}
            </p>
          )}
          <div>
            <button
              type="button"
              disabled={busy}
              onClick={() => setMode(undefined)}
            >
              Cancel
            </button>{" "}
            <button
              className="primary"
              disabled={busy || !!stale || !valid || !reason.trim()}
            >
              {busy
                ? "Saving…"
                : original
                  ? "Confirm reversal"
                  : "Confirm discount"}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

// Extra services a customer asked for, each with what it is for. They appear
// on the invoice with the parking charge. Removing one keeps both entries.
export function ChargePanel({
  r,
  d,
  reload,
}: {
  r: Rental;
  d: Data;
  reload: () => Promise<void>;
}) {
  const [mode, setMode] = useState<{ original?: Charge; revision: string }>();
  const [index, select] = useState(0);
  const [what, describe] = useState("");
  const [value, change] = useState("");
  const [reason, explain] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, note] = useState("");
  const [error, warn] = useState("");
  const entries = r.charges || [];
  const periods = billingPeriods(r);
  const active = r.price != null && r.state !== "cancelled";
  const original = mode?.original;
  // New charges go on the first invoice still owing money, else the latest.
  const open = periods.findIndex((_, i) => installmentBalance(d, r, i) > 0);
  function start(item?: Charge) {
    select(item ? item.month - 1 : open >= 0 ? open : periods.length - 1);
    describe("");
    change("");
    explain("");
    note("");
    warn("");
    setMode({ original: item, revision: r.revision });
  }
  const due = periods[index] ? installmentBalance(d, r, index) : 0;
  const amount = original ? -original.amount : Number(value);
  const priced =
    /^\d+(\.\d{1,2})?$/.test(value) && amount > 0 && amount <= 10000;
  // Removing a paid charge would leave payments above the invoice total.
  const overpaid = !!original && due + amount < 0;
  const valid = original
    ? !overpaid && !!reason.trim()
    : priced && !!what.trim();
  const stale = mode && r.revision !== mode.revision;
  if (r.state === "cancelled" && !entries.length) return null;
  if (r.price == null)
    return r.state === "cancelled" ? null : (
      <p className="chargeHint">Set the agreed price to add extra charges.</p>
    );
  return (
    <section className="discountPanel chargePanel" aria-label="Extra charges">
      {entries.length > 0 && (
        <details>
          <summary>Extra charges · {money(chargeTotal(r))}</summary>
          {entries
            .slice()
            .reverse()
            .map((item) => {
              const removed = entries.some((x) => x.original === item.id);
              return (
                <div className="discountEntry" key={item.id}>
                  <strong>
                    {item.original
                      ? "Removal"
                      : removed
                        ? "Removed charge"
                        : "Extra charge"}{" "}
                    · {money(Math.abs(item.amount))}
                  </strong>
                  <span>{item.description}</span>
                  <small>
                    {invoiceNumber(r.id, item.month - 1)} · {item.actor} ·{" "}
                    {time(item.created)}
                  </small>
                  {item.reason && <span>Reason · {item.reason}</span>}
                  {active &&
                    !mode &&
                    !item.original &&
                    !item.cardReceipt &&
                    !removed && (
                      <button type="button" onClick={() => start(item)}>
                        Remove charge
                      </button>
                    )}
                </div>
              );
            })}
        </details>
      )}
      {message && <p role="status">{message}</p>}
      {!mode && active && (
        <button type="button" onClick={() => start()}>
          Add extra charge
        </button>
      )}
      {mode && (
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            if (!valid || busy || stale) return;
            setBusy(true);
            warn("");
            try {
              await call(original ? "removeCharge" : "charge", {
                rental: r.id,
                revision: mode.revision,
                ...(original
                  ? { original: original.id, reason: reason.trim() }
                  : {
                      month: index + 1,
                      amount: value,
                      description: what.trim(),
                    }),
              });
              await reload();
              setMode(undefined);
              note(
                original
                  ? money(original.amount) +
                      " charge for " +
                      original.description +
                      " removed."
                  : money(amount) + " charge added for " + what.trim() + ".",
              );
            } catch (e) {
              warn((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <strong>
            {original
              ? "Remove " + money(original.amount) + " charge"
              : "Add extra charge"}
          </strong>
          {original ? (
            <span>{original.description}</span>
          ) : (
            <label>
              What is it for?
              <input
                autoFocus
                required
                maxLength={100}
                disabled={busy}
                value={what}
                aria-describedby={"charge-help-" + r.id}
                onChange={(e) => describe(e.target.value)}
              />
              <small id={"charge-help-" + r.id}>
                Printed on the customer’s invoice, for example Trailer wash.
              </small>
            </label>
          )}
          {!original && periods.length > 1 ? (
            <label>
              Invoice
              <select
                value={index}
                disabled={busy}
                onChange={(e) => select(Number(e.target.value))}
              >
                {periods.map((period, i) => (
                  <option key={i} value={i}>
                    {invoiceNumber(r.id, i)} · {calendarDate(period.start)} ·{" "}
                    {money(installmentBalance(d, r, i))} due
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <small>
              {invoiceNumber(r.id, index)} · {money(due)} due now
            </small>
          )}
          {original ? (
            <label>
              Reason for removal
              <input
                autoFocus
                required
                maxLength={300}
                disabled={busy}
                value={reason}
                onChange={(e) => explain(e.target.value)}
              />
            </label>
          ) : (
            <label>
              Amount ($)
              <input
                type="number"
                inputMode="decimal"
                min="0.01"
                max="10000"
                step="0.01"
                required
                disabled={busy}
                value={value}
                onChange={(e) => change(e.target.value)}
              />
            </label>
          )}
          <output aria-live="polite">
            {overpaid
              ? "Payments exceed this invoice without the charge. Record a refund first."
              : original || priced
                ? "New invoice balance " + money(due + amount)
                : "Enter an amount from $0.01 to $10,000.00"}
          </output>
          {(stale || error) && (
            <p role="alert">
              {stale
                ? "Stay changed. Cancel and review the current balance."
                : error}
            </p>
          )}
          <div>
            <button
              type="button"
              disabled={busy}
              onClick={() => setMode(undefined)}
            >
              Cancel
            </button>{" "}
            <button className="primary" disabled={busy || !!stale || !valid}>
              {busy ? "Saving…" : original ? "Remove charge" : "Add charge"}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
