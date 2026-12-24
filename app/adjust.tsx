import { useState } from "react";
import {
  type Data,
  bookingNames,
  confirmationNumber,
  invoiceNumber,
  money,
  time,
} from "./model";

const cents = (amount: number) => Math.round(amount * 100);

// What a receipt took in and what can still be given back. The database
// applies the same limit when the refund or correction is saved.
function receiptLeft(d: Data, id: number) {
  const receipt = d.payments.find((p) => p.id === id);
  if (!receipt) return undefined;
  const returned = d.payments
    .filter((p) => p.original === id)
    .reduce((sum, p) => sum - cents(p.amount), 0);
  return { receipt, returned, left: cents(receipt.amount) - returned };
}

export function ReceiptSummary({ d, id }: { d: Data; id: number }) {
  const found = receiptLeft(d, id);
  if (!found) return null;
  const { receipt, returned, left } = found;
  const stay = d.rentals.find((r) => r.id === receipt.rental)!;
  const customer = d.customers.find((c) => c.id === stay.customer)!;
  const others = d.payments.filter((p) => p.rental === stay.id);
  const several = others.filter((p) => p.amount > 0).length > 1;
  return (
    <div className="stayPrice receiptSummary">
      <strong>
        Space {stay.space} · {bookingNames(customer, stay).label}
      </strong>
      <small>
        {stay.months?.length
          ? invoiceNumber(stay.id, (receipt.billing_month || 1) - 1)
          : confirmationNumber(stay.id)}{" "}
        · Receipt #{receipt.id} · {receipt.method} · {time(receipt.created)} ET
      </small>
      <output>
        Paid <strong>{money(receipt.amount)}</strong>
      </output>
      {returned > 0 && (
        <output>
          Already refunded or reversed <strong>−{money(returned / 100)}</strong>
        </output>
      )}
      <output className="receiptLeft">
        Left to refund <strong>{money(left / 100)}</strong>
      </output>
      {left <= 0 && <p>Nothing is left to refund on this receipt.</p>}
      {several && (
        <small>
          This stay has more than one payment,{" "}
          {money(others.reduce((sum, p) => sum + cents(p.amount), 0) / 100)} in
          total after refunds. Adjust each receipt separately.
        </small>
      )}
    </div>
  );
}

export function AdjustFields({ d, id }: { d: Data; id: number }) {
  const [amount, setAmount] = useState("");
  const left = receiptLeft(d, id)?.left ?? 0;
  const over = cents(Number(amount)) > left;
  const hasFee = d.rentals.some((r) =>
    r.charges?.some((c) => c.cardReceipt === id),
  );
  return (
    <>
      <ReceiptSummary d={d} id={id} />
      <label>
        Amount ($) *
        <input
          name="amount"
          type="number"
          required
          min="0.01"
          max={(left / 100).toFixed(2)}
          step="0.01"
          value={amount}
          aria-invalid={over || undefined}
          aria-describedby={over ? "adjustOver" : undefined}
          onChange={(e) => setAmount(e.target.value)}
        />
      </label>
      {over && left > 0 && (
        <p id="adjustOver" role="alert">
          Only {money(left / 100)} is left on this receipt.
        </p>
      )}
      {left > 0 && (
        <button
          type="button"
          className="fullAmount"
          onClick={() => setAmount((left / 100).toFixed(2))}
        >
          Use full amount · {money(left / 100)}
        </button>
      )}
      {hasFee && (
        <p>
          Enter the full amount reversed in Square, including the fee. The
          invoice fee will decrease proportionally.
        </p>
      )}
      <label>
        Reason *
        <input name="reason" required />
      </label>
    </>
  );
}

export const canAdjust = (d: Data, id: number) =>
  (receiptLeft(d, id)?.left ?? 0) > 0;
