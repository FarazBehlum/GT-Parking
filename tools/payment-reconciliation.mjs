// Adapter only. The caller supplies the Square lookup and the database connection.
const validId = (value) =>
  typeof value === "string" && /^[\w-]{1,128}$/.test(value);
const tag = "GT Parking online reservation";
function requireMatch(ok) {
  if (!ok) throw Error("Payment reconciliation incomplete");
}

export function reconciler({ db, getPayment, location }) {
  requireMatch(validId(location));
  return async ({ eventId, paymentId, type }) => {
    requireMatch(
      validId(eventId) &&
        validId(paymentId) &&
        ["payment.created", "payment.updated"].includes(type),
    );
    // Fetch current state outside the transaction. Never trust amounts from a webhook.
    const p = await getPayment(paymentId);
    requireMatch(p?.id === paymentId && p.location_id === location);

    const money = p.total_money;
    const refunded = p.refunded_money?.amount ?? 0;
    const refund = refunded > 0 || !!p.refund_ids?.length;
    // A free register sale is normal. The database refuses one on a booking.
    if (p.status === "COMPLETED" && p.order_id) {
      requireMatch(validId(p.order_id));
      requireMatch(
        Number.isSafeInteger(money?.amount) &&
          money.amount >= 0 &&
          money.amount <= 2147483647 &&
          typeof money.currency === "string" &&
          /^[A-Z]{3}$/.test(money.currency) &&
          typeof p.created_at === "string" &&
          Number.isFinite(Date.parse(p.created_at)) &&
          Date.parse(p.created_at) <= Date.now() &&
          (!p.refunded_money ||
            (Number.isSafeInteger(p.refunded_money.amount) &&
              refunded >= 0 &&
              p.refunded_money.currency === money.currency)) &&
          (p.refund_ids == null || Array.isArray(p.refund_ids)),
      );
    }
    return db.transaction(async (tx) => {
      const completed = p.status === "COMPLETED" && !!p.order_id;
      const { rows } = await tx.query(
        "select gt_receiver.record_payment($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) as outcome",
        [
          eventId,
          paymentId,
          type,
          p.status,
          p.order_id || null,
          p.note === tag,
          completed ? money.amount : null,
          completed ? money.currency : null,
          completed ? new Date(p.created_at).toISOString() : null,
          completed && refund ? refunded : null,
        ],
      );
      return rows[0].outcome;
    });
  };
}
