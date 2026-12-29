import { useEffect, useRef, useState } from "react";
import {
  call,
  confirmationNumber,
  money,
  paymentMethods,
  time,
  type Data,
} from "./model";
type Invoice = {
  number: string;
  created: string;
  amount: number;
  count: number;
};
type Line = {
  rental: number;
  month: number;
  space: number;
  due: number;
  allocated?: number;
};
type Balance = {
  due: number;
  lines: Line[];
  history: {
    amount: number;
    method: string;
    created: string;
    receipts: number[];
  }[];
};
type Quote = {
  version: string;
  lines: Line[];
  amount: number;
  remaining: number;
};
const dollars = (cents: number) => money(cents / 100);

export function SavedInvoices({
  payer,
  open,
}: {
  payer: number;
  open: (number: string) => void;
}) {
  const [list, set] = useState<Invoice[]>(),
    [error, fail] = useState("");
  useEffect(() => {
    let live = true;
    call("combinedList", { payer })
      .then((rows) => {
        if (live) set(rows);
      })
      .catch((e) => {
        if (live) fail(e.message);
      });
    return () => {
      live = false;
    };
  }, [payer]);
  if (error) return <p role="alert">{error}</p>;
  if (!list?.length) return null;
  return (
    <details>
      <summary>Saved invoices and payments ({list.length})</summary>
      {list.map((i) => (
        <button
          className="mergeOption"
          key={i.number}
          onClick={() => open(i.number)}
        >
          {i.number} · {dollars(i.amount)} at issue
          <small>
            {time(i.created)} · {i.count} billing periods
          </small>
        </button>
      ))}
    </details>
  );
}

export function CombinedPayment({
  d,
  payer,
  number,
  back,
  reload,
}: {
  d: Data;
  payer: number;
  number: string;
  back: () => void;
  reload: () => Promise<void>;
}) {
  const [balance, set] = useState<Balance>(),
    [quote, review] = useState<Quote>(),
    [amount, enter] = useState(""),
    [method, choose] = useState(""),
    [note, write] = useState(""),
    [busy, lock] = useState(false),
    [error, fail] = useState(""),
    [result, success] = useState(""),
    [refresh, retry] = useState(0);
  const request = useRef(""),
    pending = useRef(false);
  useEffect(() => {
    let live = true;
    set(undefined);
    review(undefined);
    call("combinedBalance", { payer, number })
      .then((b: Balance) => {
        if (live) {
          set(b);
          enter(b.due > 0 ? (b.due / 100).toFixed(2) : "");
        }
      })
      .catch((e) => {
        if (live) fail(e.message);
      });
    return () => {
      live = false;
    };
  }, [payer, number, refresh]);
  const excluded = balance?.lines.some((l) =>
    d.reportScope?.stays.includes(l.rental),
  );
  async function submit() {
    if (pending.current || !balance || excluded) return;
    pending.current = true;
    lock(true);
    fail("");
    success("");
    try {
      const args = { number, payer, amount, method, note: note.trim() };
      if (!quote) {
        const next = await call("combinedQuote", args);
        request.current = crypto.randomUUID();
        review(next);
      } else {
        const saved = await call("combinedPayment", {
          ...args,
          version: quote.version,
          requestId: request.current,
        });
        success(
          "Recorded " +
            dollars(saved.amount) +
            " by " +
            saved.method +
            ". Remaining balance " +
            dollars(saved.remaining) +
            ".",
        );
        review(undefined);
        choose("");
        write("");
        retry((n) => n + 1);
        await reload();
      }
    } catch (e) {
      fail((e as Error).message);
    } finally {
      lock(false);
      pending.current = false;
    }
  }
  return (
    <div className="customerTools">
      <button disabled={busy} onClick={back}>
        Back to combined invoices
      </button>
      <div className="mergeProfile">
        <small>{number}</small>
        <strong>{d.customers.find((c) => c.id === payer)?.name}</strong>
        {balance && (
          <b>
            {balance.due < 0 ? "Credit " : "Balance due "}
            {dollars(Math.abs(balance.due))}
          </b>
        )}
      </div>
      {result && <p role="status">{result}</p>}
      {error && <p role="alert">{error}</p>}
      {!balance && !error && <p role="status">Checking balances…</p>}
      {excluded && (
        <p role="alert">
          A stay is marked as a test. Review the invoice before recording
          payment.
        </p>
      )}
      {balance && (
        <>
          {balance.due > 0 && !excluded && (
            <>
              {!quote ? (
                <>
                  <label>
                    Payment amount ($)
                    <input
                      inputMode="decimal"
                      value={amount}
                      onChange={(e) => enter(e.target.value)}
                      disabled={busy}
                    />
                  </label>
                  <label>
                    Payment method
                    <select
                      value={method}
                      disabled={busy}
                      onChange={(e) => choose(e.target.value)}
                    >
                      <option value="">Choose method</option>
                      {paymentMethods.map((m) => (
                        <option key={m} value={m}>
                          {m === "Square" ? "Square (no added fee)" : m}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Payment reference or note
                    <input
                      value={note}
                      maxLength={180}
                      disabled={busy}
                      onChange={(e) => write(e.target.value)}
                    />
                  </label>
                  <small>
                    Record money already received. Partial payments are split in
                    proportion to each outstanding balance. No card is charged.
                  </small>
                </>
              ) : (
                <>
                  <strong>
                    {dollars(quote.amount)} · {method}
                  </strong>
                  <small>{note}</small>
                </>
              )}
              <h3>{quote ? "Review allocation" : "Current balances"}</h3>
              {(quote?.lines ?? balance.lines).map((l) => {
                const stay = d.rentals.find((r) => r.id === l.rental),
                  truck = d.vehicles.find((v) => v.id === stay?.vehicle);
                return (
                  <div key={l.rental + "-" + l.month} className="invoicePick">
                    <b>
                      Space {l.space} ·{" "}
                      {truck?.plate ||
                        truck?.unit ||
                        confirmationNumber(l.rental)}
                    </b>
                    <div>
                      {confirmationNumber(l.rental)} · Period {l.month}
                    </div>
                    <div>
                      {dollars(l.due)} outstanding
                      {quote && (
                        <>
                          {" "}
                          · <strong>
                            {dollars(l.allocated || 0)} applied
                          </strong>{" "}
                          · {dollars(l.due - (l.allocated || 0))} left
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
              {quote && (
                <>
                  <b>Remaining after payment {dollars(quote.remaining)}</b>
                  <button
                    disabled={busy}
                    onClick={() => {
                      review(undefined);
                      fail("");
                      retry((n) => n + 1);
                    }}
                  >
                    Edit payment
                  </button>
                </>
              )}
              <button
                className="primary"
                disabled={busy || !method || !amount}
                onClick={submit}
              >
                {quote
                  ? "Confirm payment of " + dollars(quote.amount)
                  : "Preview allocation"}
              </button>
            </>
          )}
          {!!balance.history.length && (
            <>
              <h3>Combined payments</h3>
              {balance.history.map((h) => (
                <div key={h.receipts.join("-")}>
                  <b>
                    {dollars(h.amount)} · {h.method}
                  </b>
                  <small>
                    {time(h.created)} · Receipts #{h.receipts.join(", #")}
                  </small>
                </div>
              ))}
              <small>
                Current balances include individual payments, refunds and
                corrections.
              </small>
            </>
          )}
        </>
      )}
    </div>
  );
}
