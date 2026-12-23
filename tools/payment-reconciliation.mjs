// Offline adapter. No token, network client, database connection or deployment entry point.
const validId = (value) =>
  typeof value === "string" && /^[\w-]{1,128}$/.test(value);
const tag = "GT Parking online reservation";
function requireMatch(ok) {
  if (!ok) throw Error("Payment reconciliation incomplete");
}

// Draft only. The rehearsal creates these private tables inside disposable Postgres.
export const rehearsalSchema = `
create table gt_internal.square_events (
  event_id text primary key, payment_id text not null, event_type text not null,
  outcome text not null, received_at timestamptz not null default now()
);
create table gt_internal.square_payment_orders (
  payment_id text primary key, order_id text not null
);
alter table gt_internal.square_events enable row level security;
alter table gt_internal.square_payment_orders enable row level security;
revoke all on gt_internal.square_events, gt_internal.square_payment_orders
  from public, anon, authenticated;
`;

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
    return db.transaction(async (tx) => {
      const query = async (sql, args) => (await tx.query(sql, args)).rows;
      const inserted = await query(
        `
        insert into gt_internal.square_events(event_id,payment_id,event_type,outcome)
        values ($1,$2,$3,'processing') on conflict do nothing returning event_id`,
        [eventId, paymentId, type],
      );
      if (!inserted.length) {
        const [prior] = await query(
          "select * from gt_internal.square_events where event_id=$1",
          [eventId],
        );
        requireMatch(
          prior.payment_id === paymentId &&
            prior.event_type === type &&
            prior.outcome !== "processing",
        );
        return "duplicate";
      }
      async function finish(outcome) {
        await query(
          "update gt_internal.square_events set outcome=$2 where event_id=$1",
          [eventId, outcome],
        );
        return outcome;
      }
      if (["PENDING", "APPROVED", "FAILED", "CANCELED"].includes(p.status))
        return finish("not_completed");
      requireMatch(p.status === "COMPLETED");
      if (!p.order_id && p.note !== tag) return finish("unrelated");
      requireMatch(validId(p.order_id));
      const [booking] = await query(
        "select token from gt_internal.online_bookings where order_id=$1",
        [p.order_id],
      );
      if (!booking) {
        requireMatch(p.note !== tag); // Order attachment may still be in flight.
        return finish("unrelated");
      }
      const money = p.total_money;
      const refunded = p.refunded_money?.amount ?? 0;
      requireMatch(
        Number.isSafeInteger(money?.amount) &&
          money.amount > 0 &&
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
      const refund = refunded > 0 || !!p.refund_ids?.length;
      // Serialize distinct events for one payment, including concurrent first deliveries.
      const bound = await query(
        `
        insert into gt_internal.square_payment_orders as existing(payment_id,order_id)
        values ($1,$2) on conflict(payment_id) do update set order_id=excluded.order_id
        where existing.order_id=excluded.order_id returning payment_id`,
        [paymentId, p.order_id],
      );
      requireMatch(bound.length === 1);
      const conflicts = await query(
        `
        select 1 from gt_internal.online_bookings where payment_id=$1 and token<>$2
        union all select 1 from gt_internal.online_extra_payments where payment_id=$1 and token<>$2`,
        [paymentId, booking.token],
      );
      requireMatch(!conflicts.length);
      // The existing locked ledger decides eligibility, USD price, expiry and extra payments.
      const [row] = await query(
        "select public.online_booking($1,$2::jsonb) as result",
        [
          refund ? "refunded" : "paid",
          JSON.stringify({
            payment: paymentId,
            order: p.order_id,
            cents: money.amount,
            currency: money.currency,
            paid_at: p.created_at,
            refunded_cents: refunded,
          }),
        ],
      );
      requireMatch(["confirmed", "review"].includes(row.result?.state));
      return finish(refund ? "refund_review" : row.result.state);
    });
  };
}
