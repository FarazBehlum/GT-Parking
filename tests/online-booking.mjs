import { testReconciliation } from "./payment-reconciliation.mjs";
import { createHmac, randomUUID } from "node:crypto";
import {
  bookingRequest,
  settings,
  sandboxNotification,
} from "../.local-book/book/api/service.js";
import { PGlite } from "@electric-sql/pglite";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
const db = new PGlite();
await db.exec(readFileSync("demo/bootstrap.sql", "utf8"));
await db.exec(`
create role service_role;
create table auth.sessions(id uuid primary key, user_id uuid,created_at timestamptz default now(),aal text,not_after timestamptz);
create function auth.jwt() returns jsonb language sql as $$ select current_setting('demo.jwt')::jsonb $$;
insert into auth.sessions(id,user_id,aal) select id,id,'aal1' from auth.users;
`);
for (const file of readdirSync("supabase/migrations")
  .filter((f) => f.endsWith(".sql"))
  .sort()) {
  await db.exec(readFileSync("supabase/migrations/" + file, "utf8"));
  if (file.endsWith("_date_only_stays.sql"))
    await db.exec(readFileSync("demo/seed.sql", "utf8"));
}

const actor = randomUUID(),
  origin = "https://booking.example.com";
await db.exec(`insert into auth.users(id) values ('${actor}');
insert into employees(id,name,role) values ('${actor}','Online reservations','disabled');
update spaces set blocked='Testing' where id<>2;`);
for (const role of ["anon", "authenticated"]) {
  await db.exec("set role " + role);
  await assert.rejects(
    db.query("select public.online_booking('expired','{}')"),
    /permission denied/,
  );
  await assert.rejects(
    db.query("select * from gt_internal.online_bookings"),
    /permission denied/,
  );
  await assert.rejects(
    db.query("select public.booking_email('due','{}')"),
    /permission denied/,
  );
  await assert.rejects(
    db.query("select * from gt_internal.booking_emails"),
    /permission denied/,
  );
  await db.exec("reset role");
}
const one = async (sql, args = []) => (await db.query(sql, args)).rows[0];
const env = {
  GT_BOOKING_MODE: "sandbox",
  GT_BOOKING_ORIGIN: origin,
  GT_SQUARE_ACCESS_TOKEN: "test",
  GT_SQUARE_LOCATION_ID: "test-location",
  GT_SQUARE_WEBHOOK_KEY: "test-webhook",
  GT_BOOKING_CRON_SECRET: randomUUID(),
  GT_BOOKING_ACTOR_ID: actor,
  GT_BOOKING_SUPABASE_URL: "https://test.example.com",
  GT_BOOKING_SUPABASE_KEY: "test",
  NEXT_PUBLIC_SUPABASE_URL: "https://real.example.com",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_employee_test",
  GT_POSTMARK_TOKEN: "POSTMARK_API_TEST",
  GT_MAIL_FROM: "GT Truck Parking <reservations@booking.example.com>",
};
const cfg = settings(env);
assert(cfg);
assert.deepEqual(cfg.mail, {
  token: "POSTMARK_API_TEST",
  from: env.GT_MAIL_FROM,
});
assert.equal(settings({ ...env, GT_POSTMARK_TOKEN: "" }).mail, null);
assert.equal(
  settings({ ...env, GT_POSTMARK_TOKEN: "not-the-test-token" }).mail,
  null,
);
assert.equal(settings({ ...env, GT_MAIL_FROM: "Office <bad" }), null);
const live = {
  ...env,
  GT_BOOKING_MODE: "production",
  GT_BOOKING_SUPABASE_URL: env.NEXT_PUBLIC_SUPABASE_URL,
};
assert(settings(live));
// Checkout opens without email settings while emails are on hold (D-084).
assert.equal(settings({ ...live, GT_POSTMARK_TOKEN: "" }).mail, null);
assert.equal(settings({}), null);
assert.equal(settings({ ...env, GT_BOOKING_MODE: "production" }), null);
assert.equal(
  settings({ ...env, GT_BOOKING_SUPABASE_URL: env.NEXT_PUBLIC_SUPABASE_URL }),
  null,
);
let payment;
const employeeAuth = "Bearer active.employee.session";
let staffChecks = 0;
let bookingCalls = 0;
let missingLinkOrder;
let deleteReceipt;
const links = new Map();
let failure;
const mails = [];
const accepted = () =>
  Response.json({ ErrorCode: 0, MessageID: "message-" + mails.length });
let postmark = accepted;
const send = async (url, opts) => {
  try {
    const body = opts.body && JSON.parse(opts.body);
    if (
      url ===
      env.NEXT_PUBLIC_SUPABASE_URL + "/rest/v1/rpc/employee_session"
    ) {
      staffChecks++;
      assert.equal(
        opts.headers.apikey,
        env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
      );
      assert.deepEqual(body, { action: "check" });
      assert.equal(opts.redirect, "error");
      if (opts.headers.Authorization === "Bearer expired.employee.session")
        return Response.json({ expires: "2000-01-01T00:00:00Z" });
      if (opts.headers.Authorization !== employeeAuth)
        return Response.json({}, { status: 403 });
      return Response.json({
        expires: new Date(Date.now() + 60000).toISOString(),
      });
    }
    assert.notEqual(opts.headers.Authorization, employeeAuth);
    bookingCalls++;
    const rpc =
      /^https:\/\/test\.example\.com\/rest\/v1\/rpc\/(online_booking|booking_email)$/.exec(
        url,
      );
    if (url === "https://api.postmarkapp.com/email") {
      assert.equal(
        opts.headers["X-Postmark-Server-Token"],
        "POSTMARK_API_TEST",
      );
      mails.push(body);
      return postmark(mails.length);
    }
    if (rpc) {
      await db.exec("set role service_role");
      try {
        return Response.json(
          (
            await one(`select public.${rpc[1]}($1,$2) as result`, [
              body.op,
              body.p,
            ])
          ).result,
        );
      } finally {
        await db.exec("reset role");
      }
    }
    assert(url.startsWith("https://connect.squareupsandbox.com/v2/"));
    if (opts.method === "POST") {
      assert.equal(body.pre_populated_data, undefined);
      assert.equal(body.payment_note, "GT Parking online reservation");
      assert.equal(body.checkout_options.allow_tipping, false);
      assert.equal(
        body.checkout_options.accepted_payment_methods.apple_pay,
        true,
      );
      assert.equal(
        body.checkout_options.accepted_payment_methods.bank_account,
        false,
      );
      assert.equal(
        body.checkout_options.redirect_url,
        origin + "/book/sandbox?return=1",
      );
      const id = body.idempotency_key;
      links.set(id, body.quick_pay.price_money);
      return Response.json({
        payment_link: {
          id,
          order_id: "order-" + id,
          url: "https://sandbox.square.link/u/test",
        },
      });
    }
    if (opts.method === "DELETE" && deleteReceipt)
      return Response.json(deleteReceipt);
    if (opts.method === "DELETE" && missingLinkOrder)
      return new Response("{}", { status: 404 });
    if (missingLinkOrder && url.includes("/orders/"))
      return Response.json({ order: missingLinkOrder });
    if (opts.method === "DELETE")
      return Response.json({
        cancelled_order_id: "order-" + url.split("/").pop(),
      });
    assert(url.endsWith("/payments/" + payment.id));
    return Response.json({ payment });
  } catch (e) {
    failure = e;
    throw e;
  }
};
const call = async (data, search = "", headers = {}, config = cfg) => {
  const ip = headers["x-real-ip"] ?? "192.0.2.1";
  const response = await bookingRequest(
    new Request(origin + "/book/api" + search, {
      method: "POST",
      headers: {
        origin,
        "Content-Type": "application/json",
        ...(search ? {} : { authorization: employeeAuth }),
        ...headers,
        "x-real-ip": ip,
      },
      body: JSON.stringify(data),
    }),
    config,
    send,
  );
  if (failure) throw failure;
  return { status: response.status, ...(await response.json()) };
};
const hook = async (id, signed = true) => {
  const event = {
    type: "payment.updated",
    data: { object: { payment: { id } } },
  };
  const sig = createHmac("sha256", cfg.signing)
    .update(origin + "/book/api?webhook" + JSON.stringify(event))
    .digest("base64");
  return call(event, "?webhook", {
    "x-square-hmacsha256-signature": signed ? sig : "bad",
  });
};
const setup = { ...env, GT_BOOKING_MODE: "sandbox-verify" };
assert.equal(settings(setup), null);
for (const type of ["payment.created", "payment.updated"]) {
  const raw = JSON.stringify({
    type,
    data: { object: { payment: { id: "sample" } } },
  });
  const url = origin + "/book/api?webhook";
  const signature = createHmac("sha256", cfg.signing)
    .update(url + raw)
    .digest("base64");
  const notification = (body = raw) =>
    new Request(url, {
      method: "POST",
      headers: { "x-square-hmacsha256-signature": signature },
      body,
    });
  assert.equal((await sandboxNotification(notification(), env)).status, 503);
  assert.equal(
    (
      await sandboxNotification(notification(), {
        ...setup,
        GT_SQUARE_WEBHOOK_KEY: "",
      })
    ).status,
    503,
  );
  assert.equal(
    (await sandboxNotification(notification(raw + " "), setup)).status,
    403,
  );
  assert.equal(
    (
      await sandboxNotification(notification(), {
        ...setup,
        GT_BOOKING_ORIGIN: "https://wrong.example.com",
      })
    ).status,
    403,
  );
  assert.deepEqual(
    await (await sandboxNotification(notification(), setup)).json(),
    { verified: true, sandbox: true },
  );
}
const checkout = {
  op: "checkout",
  plan: "daily",
  arrival: "2035-01-01",
  departure: "2035-01-15",
  cents: 42000,
  token: randomUUID(),
  name: "Test Driver",
  phone: "954-555-0123",
  email: "test@example.com",
  vehicle: "Bobtail",
  plate: "TEST-ONLINE",
  accepted: true,
};
const status = async (token) => call({ op: "status", token });
// An open tab from before the access change cannot keep using any guest
// operation. Neither missing nor rejected credentials can reach the ledger.
for (const op of ["availability", "checkout", "status", "cancel"]) {
  for (const authorization of [
    "",
    "Bearer expired.employee.session",
    "Bearer locked.employee.session",
  ]) {
    const result = await call({ ...checkout, op }, "", {
      authorization,
      "x-real-ip": "unauthorized-" + op,
    });
    assert.equal(result.status, 403);
  }
}
assert.equal(
  (
    await call(
      checkout,
      "",
      { "x-real-ip": "misconfigured" },
      { ...cfg, employees: null },
    )
  ).status,
  403,
);
assert.equal(staffChecks, 8);
assert.equal(bookingCalls, 0);
assert.equal(links.size, 0);
// The future live checkout stays independent of employee authentication.
const publicConfig = settings(live);
const publicResponse = await bookingRequest(
  new Request(origin + "/book/api", {
    method: "POST",
    headers: { origin, "Content-Type": "application/json" },
    body: JSON.stringify({ ...checkout, op: "availability" }),
  }),
  publicConfig,
  async (url, opts) => {
    assert.equal(
      url,
      env.NEXT_PUBLIC_SUPABASE_URL + "/rest/v1/rpc/online_booking",
    );
    assert.equal(JSON.parse(opts.body).op, "availability");
    return Response.json({ state: "available" });
  },
);
assert.equal(publicResponse.status, 200);
const pay = async (q, amount = q.cents, extra = {}) => {
  payment = {
    ...extra,
    id: "payment-" + q.token,
    order_id: "order-" + q.token,
    status: "COMPLETED",
    location_id: cfg.location,
    total_money: { currency: "USD", amount },
  };
  assert.equal((await hook(payment.id)).status, 200);
  return (await status(q.token)).state;
};
assert.equal(
  (await call(checkout, "", { origin: "https://elsewhere.example.com" }))
    .status,
  403,
);
assert.equal(
  (await call({ ...checkout, op: "availability", rates: { daily: 1 } })).cents,
  42000,
);
// Weekly was dropped from online booking (D-085): the server and the database refuse it.
assert.equal(
  (await call({ ...checkout, op: "availability", plan: "weekly" })).status,
  400,
);
await assert.rejects(
  db.query(
    "insert into gt_internal.online_bookings(token,space,first_day,last_day,plan,cents,guest,actor) values($1,1,'2035-01-01','2035-01-08','weekly',21000,'{}',$2)",
    [randomUUID(), actor],
  ),
  /online_bookings_online_plans/,
);
assert.equal((await call({ ...checkout, cents: 1 })).status, 409);
assert.equal((await status(checkout.token)).state, "unknown");
assert.equal((await call(checkout)).status, 200);
assert.deepEqual(links.get(checkout.token), { currency: "USD", amount: 42000 });
assert.equal((await call({ ...checkout, op: "availability" })).state, "full");
assert.equal(
  (
    await call({
      ...checkout,
      token: randomUUID(),
      phone: "9545550199",
      plate: "TEST-ALT",
    })
  ).status,
  409,
);
assert.equal(links.size, 1);
await assert.rejects(
  db.query(
    "insert into rentals(customer,space,arrival,departure,state,terms) values (1,2,'2035-01-04','2035-01-05','reserved','advance')",
  ),
  /held during online checkout/,
);
assert.equal((await hook("bad", false)).status, 403);
assert.equal((await status(checkout.token)).state, "pending");
payment = {
  id: "wrong",
  order_id: "order-" + checkout.token,
  location_id: "another",
  status: "COMPLETED",
  total_money: { amount: 42000, currency: "USD" },
};
await hook("wrong");
payment.location_id = cfg.location;
for (const state of ["PENDING", "FAILED", "CANCELED"]) {
  payment.status = state;
  assert.equal((await hook("wrong")).status, 200);
  assert.equal((await status(checkout.token)).state, "pending");
  assert.equal(
    (await db.query("select 1 from payments where employee=$1", [actor])).rows
      .length,
    0,
  );
}
await testReconciliation(db, checkout);
assert.equal(await pay(checkout), "confirmed");
assert.equal(await pay(checkout), "confirmed");
const confirmation = await status(checkout.token);
assert.equal(confirmation.guest, undefined);
assert.equal(confirmation.space, undefined);
assert.deepEqual(
  (
    await db.query(
      "select r.state,r.space,r.price::float8,p.amount::float8,p.method,p.is_advance from rentals r join payments p on p.rental=r.id where r.id=$1",
      [confirmation.rental],
    )
  ).rows,
  [
    {
      state: "reserved",
      space: 2,
      price: 420,
      amount: 420,
      method: "Square",
      is_advance: true,
    },
  ],
);
assert.equal((await call({ ...checkout, op: "availability" })).state, "full");
const month = {
  ...checkout,
  token: randomUUID(),
  plan: "monthly",
  arrival: "2035-01-31",
  departure: "2035-02-27",
  cents: 75000,
};
assert.equal((await call(month)).status, 200);
assert.equal(await pay(month), "confirmed");
const daily = {
  ...checkout,
  token: randomUUID(),
  plan: "daily",
  arrival: "2035-03-10",
  departure: "2035-03-12",
  cents: 6000,
};
assert.equal((await call(daily)).status, 200);
assert.equal(await pay(daily, 1), "review");
const expired = { ...daily, token: randomUUID() };
assert.equal(
  (await call(expired, "", { "x-real-ip": "192.0.2.2" })).status,
  200,
);
await db.query(
  "update gt_internal.online_bookings set expires=now()-interval '5 min' where token=$1",
  [expired.token],
);
assert.equal((await call({}, "?cleanup")).status, 403);
const cron = { authorization: "Bearer " + cfg.cron };
const sweep = await call({}, "?cleanup", cron);
assert.equal(sweep.removed, 1);
// Two confirmed stays, one email each, despite the replayed notification.
// The mismatched daily payment went to review and gets none.
assert.equal(sweep.emailed, 2);
assert.equal(mails.length, 2);
const [firstMail, monthMail] = mails;
const firstNumber = "CNF-" + String(confirmation.rental).padStart(6, "0");
assert.equal(firstMail.To, "test@example.com");
assert.equal(firstMail.From, env.GT_MAIL_FROM);
assert.equal(firstMail.ReplyTo, "gt.businessgroupfl@gmail.com");
assert.equal(firstMail.MessageStream, "outbound");
assert.equal(
  firstMail.Subject,
  "Your GT Truck Parking reservation " + firstNumber,
);
for (const part of [
  "Hi Test,",
  "Confirmation number: " + firstNumber,
  "Plan: Daily",
  "Arrival: Monday, January 1, 2035",
  "Departure: Monday, January 15, 2035",
  "Vehicle plate: TEST-ONLINE",
  "Paid: $420.00 through Square",
  "(864) 524-8244",
])
  assert(firstMail.TextBody.includes(part), part);
assert(!firstMail.TextBody.includes("first month"));
assert(firstMail.HtmlBody.includes(firstNumber));
assert(monthMail.TextBody.includes("Paid: $750.00"));
assert(monthMail.TextBody.includes("covers the first month"));
assert.deepEqual(
  (
    await db.query(
      "select details->>'number' as number, details->>'recipient' as recipient from events where action='emailDocument' and employee=$1 order by id",
      [actor],
    )
  ).rows[0],
  { number: firstNumber, recipient: "test@example.com" },
);
assert.equal((await call({}, "?cleanup", cron)).emailed, 0);
assert.equal(mails.length, 2);
assert.equal((await status(expired.token)).state, "expired");
assert.equal(await pay(expired), "review");
const fresh = { ...daily, token: randomUUID() };
assert.equal((await call(fresh, "", { "x-real-ip": "192.0.2.3" })).status, 200);
assert.equal(await pay(fresh), "confirmed");
const blocked = {
  ...daily,
  token: randomUUID(),
  arrival: "2035-05-01",
  departure: "2035-05-03",
};
assert.equal(
  (await call(blocked, "", { "x-real-ip": "192.0.2.4" })).status,
  200,
);
await db.exec("update spaces set blocked='Repair' where id=2");
assert.equal(await pay(blocked), "review");
assert.equal(await pay(blocked), "review");
assert.equal(
  (
    await one("select count(*)::int as n from desk_items where employee=$1", [
      actor,
    ])
  ).n,
  3,
);
assert.equal(
  (
    await one("select count(*)::int as n from payments where employee=$1", [
      actor,
    ])
  ).n,
  3,
);

// Email delivery: retry a failed send, stop at a bounce, give up after a day.
assert.equal((await call({}, "?cleanup", cron)).emailed, 1);
assert.equal(mails.length, 3);
await db.exec("update spaces set blocked=null where id=2");
const later = async (arrival, departure, ip) => {
  const q = { ...daily, token: randomUUID(), arrival, departure };
  assert.equal((await call(q, "", { "x-real-ip": ip })).status, 200);
  assert.equal(await pay(q), "confirmed");
  return (await status(q.token)).rental;
};
const retried = await later("2035-06-01", "2035-06-03", "192.0.2.5");
const bounced = await later("2035-07-01", "2035-07-03", "192.0.2.6");
const start = mails.length;
postmark = (n) =>
  n === start + 1
    ? new Response("{}", { status: 500 })
    : Response.json({ ErrorCode: 406, Message: "Inactive" }, { status: 422 });
assert.equal((await call({}, "?cleanup", cron)).emailed, 0);
const mailState = async (rental) =>
  one(
    "select state, attempts, last_error from gt_internal.booking_emails where rental=$1",
    [rental],
  );
assert.deepEqual(await mailState(retried), {
  state: "queued",
  attempts: 1,
  last_error: "Postmark 500 ",
});
assert.equal((await mailState(bounced)).state, "failed");
assert.equal((await call({}, "?cleanup", cron)).emailed, 0);
postmark = accepted;
await db.query(
  "update gt_internal.booking_emails set next_try=now() where rental=$1",
  [retried],
);
assert.equal((await call({}, "?cleanup", cron)).emailed, 1);
assert.equal((await mailState(retried)).state, "sent");
const stale = await later("2035-08-01", "2035-08-03", "192.0.2.7");
await db.query(
  "update gt_internal.booking_emails set created=now()-interval '2 days' where rental=$1",
  [stale],
);
const sentBefore = mails.length;
assert.equal((await call({}, "?cleanup", cron)).emailed, 0);
assert.equal(mails.length, sentBefore);
assert.equal((await mailState(stale)).state, "failed");
assert.deepEqual(
  (
    await db.query(
      "select note from desk_items where employee=$1 and note like 'Confirmation email%' order by id",
      [actor],
    )
  ).rows.map((r) => r.note.slice(0, 33)),
  [bounced, stale].map(
    (r) => "Confirmation email for CNF-" + String(r).padStart(6, "0"),
  ),
);

// Review finding 1: lateness follows Square's payment time, and a stay whose
// hold expired before its notification arrived still needs a free space.
const minutesAgo = (n) => new Date(Date.now() - n * 60000).toISOString();
const expireHold = (token, minutes) =>
  db.query(
    "update gt_internal.online_bookings set expires=now()-make_interval(mins=>$2) where token=$1",
    [token, minutes],
  );
const held = async (arrival, departure, ip) => {
  const q = { ...daily, token: randomUUID(), arrival, departure };
  assert.equal((await call(q, "", { "x-real-ip": ip })).status, 200);
  return q;
};
const onTime = await held("2035-09-01", "2035-09-03", "192.0.2.8");
await expireHold(onTime.token, 1);
assert.equal(
  await pay(onTime, onTime.cents, { created_at: minutesAgo(5) }),
  "confirmed",
);
const late = await held("2035-09-10", "2035-09-12", "192.0.2.9");
await expireHold(late.token, 5);
assert.equal(
  await pay(late, late.cents, { created_at: minutesAgo(1) }),
  "review",
);
const taken = await held("2035-10-01", "2035-10-03", "192.0.2.10");
await expireHold(taken.token, 1);
await db.exec(
  "insert into rentals(customer,space,arrival,departure,state,terms) values (1,2,'2035-10-02','2035-10-03','reserved','advance')",
);
assert.equal(
  await pay(taken, taken.cents, { created_at: minutesAgo(5) }),
  "review",
);

// Review finding 2: a second payment on a paid order is acknowledged, keeps
// the stay and leaves one staff note however often Square resends it.
const extraNotes = async () =>
  (
    await one(
      "select count(*)::int as n from desk_items where note like 'Review extra online payment%'",
    )
  ).n;
payment = {
  ...payment,
  id: "payment-extra",
  order_id: "order-" + onTime.token,
};
assert.equal((await hook("payment-extra")).status, 200);
assert.equal((await hook("payment-extra")).status, 200);
assert.equal(await extraNotes(), 1);
const kept = await status(onTime.token);
assert.equal(kept.state, "confirmed");
assert.equal(
  (
    await one("select count(*)::int as n from payments where rental=$1", [
      kept.rental,
    ])
  ).n,
  1,
);

// Review finding 3: accurate messages for a repeated checkout, and a customer
// can release their own unpaid hold and start again.
const again = await held("2035-11-01", "2035-11-03", "192.0.2.11");
const twin = await call({ ...again, token: randomUUID() }, "", {
  "x-real-ip": "192.0.2.12",
});
assert.equal(twin.status, 409);
assert.equal(twin.state, "duplicate");
assert.match(twin.error, /already has a checkout in progress/);
const edited = await call({ ...again, name: "Other Name" }, "", {
  "x-real-ip": "192.0.2.12",
});
assert.equal(edited.state, "changed");
assert.equal((await call({ ...again, op: "cancel" })).state, "released");
assert.equal((await status(again.token)).state, "expired");
assert.equal((await call({ ...again, op: "cancel" })).state, "expired");
const restart = { ...again, token: randomUUID() };
assert.equal(
  (await call(restart, "", { "x-real-ip": "192.0.2.13" })).status,
  200,
);
await expireHold(restart.token, 1);
assert.equal(
  (await call(restart, "", { "x-real-ip": "192.0.2.14" })).state,
  "expired",
);
assert.equal(
  (await call({ op: "cancel", token: randomUUID() })).state,
  "unknown",
);
assert.equal((await call({ ...onTime, op: "cancel" })).state, "confirmed");
assert.equal((await status(onTime.token)).state, "confirmed");
// A missing link alone cannot establish cancellation. Even a canceled order
// must match the checkout and location before we release the space.
const lost = await held("2035-12-01", "2035-12-03", "192.0.2.15");
const cancelLost = () => call({ op: "cancel", token: lost.token });
missingLinkOrder = {
  id: "order-" + lost.token,
  location_id: cfg.location,
  state: "OPEN",
};
assert.equal((await cancelLost()).status, 409);
missingLinkOrder.state = "COMPLETED";
assert.equal((await cancelLost()).status, 409);
missingLinkOrder.state = "CANCELED";
missingLinkOrder.location_id = "other";
assert.equal((await cancelLost()).status, 409);
missingLinkOrder.location_id = cfg.location;
missingLinkOrder.id = "other";
assert.equal((await cancelLost()).status, 409);
assert.equal((await status(lost.token)).state, "pending");
missingLinkOrder.id = "order-" + lost.token;
assert.equal((await cancelLost()).state, "released");
const idOnly = await held("2035-12-11", "2035-12-13", "192.0.2.18");
const retryDelete = () => call({ op: "cancel", token: idOnly.token });
missingLinkOrder.id = "order-" + idOnly.token;
deleteReceipt = { id: "another-link" };
assert.equal((await retryDelete()).status, 409);
deleteReceipt = { id: idOnly.token, cancelled_order_id: "another-order" };
assert.equal((await retryDelete()).status, 409);
deleteReceipt = { id: idOnly.token };
missingLinkOrder.state = "OPEN";
assert.equal((await retryDelete()).status, 409);
missingLinkOrder.state = "CANCELED";
assert.equal((await retryDelete()).state, "released");
deleteReceipt = undefined;
missingLinkOrder = undefined;

// A full or partial refund does not change Square's COMPLETED status.
const refunded = await held("2036-01-01", "2036-01-03", "192.0.2.16");
for (const cents of [100, refunded.cents]) {
  assert.equal(
    await pay(refunded, refunded.cents, {
      refunded_money: { amount: cents, currency: "USD" },
    }),
    "review",
  );
}
assert.equal(await pay(refunded), "review");
assert.equal(
  (
    await one("select rental from gt_internal.online_bookings where token=$1", [
      refunded.token,
    ])
  ).rental,
  null,
);
const pendingRefund = await held("2036-02-01", "2036-02-03", "192.0.2.17");
assert.equal(
  await pay(pendingRefund, pendingRefund.cents, { refund_ids: ["pending"] }),
  "review",
);
// A refund after posting needs review without silently changing the ledger.
for (const amount of [100, 100, onTime.cents, 100, onTime.cents]) {
  assert.equal(
    await pay(onTime, onTime.cents, {
      refunded_money: { amount, currency: "USD" },
    }),
    "confirmed",
  );
}
assert.equal(
  (
    await one(
      "select count(*)::int as n from desk_items where note like 'Check Square refund for online payment %'",
    )
  ).n,
  2,
);
payment = {
  ...payment,
  id: "unattached",
  order_id: "external",
  refunded_money: undefined,
};
assert.equal((await hook(payment.id)).status, 200);
payment.note = "GT Parking online reservation";
assert.equal((await hook(payment.id)).status, 503);
// Guest details are cleared a day after expiry. A notification that arrives
// after that cannot create a stay, but staff must still hear about the money.
const cleared = await held("2036-02-10", "2036-02-12", "192.0.2.19");
await expireHold(cleared.token, 25 * 60);
missingLinkOrder = {
  id: "order-" + cleared.token,
  location_id: cfg.location,
  state: "OPEN",
};
await call({}, "?cleanup", cron);
missingLinkOrder = undefined;
assert.equal(
  await pay(cleared, cleared.cents, { created_at: minutesAgo(26 * 60) }),
  "review",
);

// Square took a payment but its notification never arrived. Cleanup leaves one
// shift note after a grace period and never confirms the stay by itself.
const unreportedNotes = async () =>
  (
    await one(
      "select count(*)::int as n from desk_items where note like 'Square shows payment %'",
    )
  ).n;
const silent = await held("2036-02-20", "2036-02-22", "192.0.2.20");
missingLinkOrder = {
  id: "order-" + silent.token,
  location_id: cfg.location,
  state: "OPEN",
};
const sweepSilent = async (minutes) => {
  await expireHold(silent.token, minutes);
  await db.query(
    "update gt_internal.online_bookings set cleanup_retry_at=null where token=$1",
    [silent.token],
  );
  assert.equal((await call({}, "?cleanup", cron)).status, 200);
};
await sweepSilent(20);
assert.equal(await unreportedNotes(), 0); // Unpaid order
missingLinkOrder.state = "COMPLETED";
missingLinkOrder.tenders = [{ id: "tender", payment_id: "payment-silent" }];
missingLinkOrder.location_id = "other";
await sweepSilent(20);
assert.equal(await unreportedNotes(), 0); // Another location
missingLinkOrder.location_id = cfg.location;
await sweepSilent(1);
assert.equal(await unreportedNotes(), 0); // The notification may be on its way
await sweepSilent(20);
await sweepSilent(20);
assert.equal(await unreportedNotes(), 1);
assert.equal(
  (
    await one("select state from gt_internal.online_bookings where token=$1", [
      silent.token,
    ])
  ).state,
  "pending",
);
missingLinkOrder = undefined;
// The notification can still arrive later and confirm an on-time payment.
assert.equal(
  await pay(silent, silent.cents, { created_at: minutesAgo(30) }),
  "confirmed",
);

// Reconcile every confirmed booking after duplicate and late notifications.
const audit = async () =>
  (await db.query(readFileSync("tools/booking-audit.sql", "utf8"))).rows[0];
const summary = await audit();
assert.ok(Number(summary.confirmed) > 0);
assert.equal(Number(summary.discrepancies), 0);
assert.ok(Number(summary.review_orders) > 0);
assert.ok(Number(summary.extra_payments) > 0);
assert.equal(Number(summary.exception_flags), 0);
assert.equal(
  Number(summary.open_reviews),
  Number(summary.review_orders) + Number(summary.extra_payments),
);
assert.equal(Number(summary.open_refund_checks), 1);
await db.exec("begin");
await db.exec("update desk_items set closed_at=now() where kind='handover'");
assert.equal(Number((await audit()).open_reviews), 0);
assert.equal(Number((await audit()).open_refund_checks), 0);
await db.query("update payments set amount=amount+1 where rental=$1", [
  confirmation.rental,
]);
assert.equal(Number((await audit()).discrepancies), 1);
await db.exec(
  "update desk_items set note='missing' where note like 'Review extra online payment %'",
);
assert.ok(Number((await audit()).exception_flags) > 0);
await db.exec("rollback");

// A private checkout switch cannot invalidate links Square already issued.
// Count only unexpired inventory, and track overdue links until cancellation.
await db.exec("begin");
await db.query(
  `
  insert into gt_internal.online_bookings
    (token,space,first_day,last_day,plan,cents,expires,guest,actor,link_id,order_id)
  select gen_random_uuid(),2,'2035-01-01','2035-01-02','daily',3000,
    now()+interval '15 minutes','{}',$1,
    case when i=1 then 'active-test' end,case when i=1 then 'active-test-order' end
  from generate_series(1,2) i
`,
  [actor],
);
const withHolds = await audit();
assert.equal(Number(withHolds.active_holds), Number(summary.active_holds) + 2);
assert.equal(Number(withHolds.active_links), Number(summary.active_links) + 1);
assert.equal(withHolds.gross_cents, summary.gross_cents);
await db.exec("rollback");

// A full batch of failed cancellations must leave room on the next run.
await db.query(
  `
  insert into gt_internal.online_bookings
    (token,space,first_day,last_day,plan,cents,expires,guest,actor,link_id,order_id)
  select gen_random_uuid(),2,'2035-01-01','2035-01-02','daily',3000,
    now()-interval '2 days'+i*interval '1 second','{}',$1,'retry-'||i,'order-'||i
  from generate_series(1,26) i
`,
  [actor],
);
const claim = async () =>
  (
    await db.query("select public.online_booking('expired','{}') as batch")
  ).rows[0].batch
    .map((item) => item.link)
    .filter((link) => link.startsWith("retry-"));
const overdue = await audit();
assert.equal(
  Number(overdue.expired_links_due),
  Number(summary.expired_links_due) + 26,
);
assert.equal(overdue.active_holds, summary.active_holds);
assert.equal((await claim()).length, 25);
const deferred = await audit();
assert.equal(
  Number(deferred.expired_links_due),
  Number(overdue.expired_links_due) - 25,
);
assert.equal(
  Number(deferred.expired_links_waiting),
  Number(overdue.expired_links_waiting) + 25,
);
assert.deepEqual(await claim(), ["retry-26"]);
assert.deepEqual(await claim(), []);
await db.exec(`update gt_internal.online_bookings set cleanup_retry_at=now()-interval '1 second'
  where link_id='retry-1'`);
assert.equal(Number((await audit()).expired_links_due), 1);
assert.deepEqual(await claim(), ["retry-1"]);

// Rehearse a staff close in disposable Postgres. Keep earlier fictional
// receipts outside this business day. Seven daily nights replace the old
// weekly checkout while preserving the six amounts in the Sandbox count.
const beforeClose = await one("select max(id) as last from payments");
for (const [arrival, departure, cents] of [
  ["2036-03-01", "2036-03-02", 3000],
  ["2036-03-10", "2036-03-17", 21000],
  ["2036-04-01", "2036-04-30", 75000],
  ["2036-05-01", "2036-05-03", 6000],
  ["2036-05-10", "2036-05-12", 6000],
  ["2036-05-20", "2036-05-22", 6000],
]) {
  const q = {
    ...(cents === 75000 ? month : daily),
    token: randomUUID(),
    arrival,
    departure,
    cents,
  };
  assert.equal(
    (await call(q, "", { "x-real-ip": "198.51.100." + links.size })).status,
    200,
  );
  assert.equal(await pay(q), "confirmed");
  assert.equal(await pay(q), "confirmed");
}
// Date only these test receipts at noon yesterday, away from the day boundary.
const { day, receipts, last } = await one(
  `with batch as (
     update payments
     set created=((now() at time zone 'America/New_York')::date-1+time '12:00')
       at time zone 'America/New_York'
     where id>$1 and employee=$2 and method='Square' and is_advance
     returning id,created
   )
   select (min(created) at time zone 'America/New_York')::date::text as day,
     count(*)::int as receipts,max(id) as last from batch`,
  [beforeClose.last, actor],
);
assert.equal(receipts, 6);
const staff = "00000000-0000-0000-0000-000000000002";
await db.exec(`set demo.actor='${staff}';
 set demo.jwt='{"session_id":"${staff}","aal":"aal1"}';
 set role authenticated;
 select employee_session('start')`);
const desk = async (op, p = {}) =>
  (await one("select public.parking($1,$2) as result", [op, JSON.stringify(p)]))
    .result;
const amounts = { Cash: 0, Zelle: 0, "Wire transfer": 0, Square: 1170 };
const close = { day, lastReceipt: last, ...amounts };
await assert.rejects(
  desk("closeDay", { ...close, Square: 1169.99 }),
  /difference/,
);
await desk("closeDay", close);
await assert.rejects(desk("closeDay", close), /Already closed/);
const saved = (await desk("read")).closes.filter((c) => c.business_day === day);
assert.equal(saved.length, 1);
assert.equal(saved[0].employee, staff);
assert.deepEqual(saved[0].expected, amounts);
assert.deepEqual(saved[0].counted, amounts);
console.log(
  "Staff close reconciled six online advances at $1,170 and rejected a duplicate",
);
// Fictional capacity, independent of the payment fixtures above.
await db.exec(
  "reset role; update spaces set blocked=null; update gt_internal.online_bookings set expires=now()-interval '1 minute' where state='pending'",
);
const requests = Array.from({ length: 13 }, (_, i) => ({
  ...checkout,
  token: randomUUID(),
  phone: "20255501" + String(i).padStart(2, "0"),
  plate: "LIMIT" + i,
  arrival: "2038-06-01",
  departure: "2038-06-02",
  cents: 3000,
  network: randomUUID(),
}));
const attempt = (i, ip) => call(requests[i], "", { "x-real-ip": ip });
assert.equal((await attempt(0, "")).status, 503);
assert.equal((await attempt(0, "invalid")).status, 503);
const first = await attempt(0, "2001:db8:1:2::1");
assert.equal(first.status, 200);
assert.equal((await attempt(1, "2001:db8:1:2::2")).status, 200);
assert.equal((await attempt(0, "2001:db8:1:2::1")).expires, first.expires);
assert.equal((await attempt(2, "2001:0db8:1:2:ffff::3")).status, 429);
assert(!links.has(requests[2].token));
await expireHold(requests[0].token, 1);
assert.equal((await attempt(2, "2001:db8:1:2::3")).status, 200);
assert.equal((await attempt(3, "203.0.113.1")).status, 200);
assert.equal((await attempt(4, "::ffff:203.0.113.1")).status, 200);
assert.equal((await attempt(5, "203.0.113.1")).state, "hold_limit");
for (let i = 5; i <= 10; i++)
  assert.equal((await attempt(i, "203.0.113." + i)).status, 200);
assert.equal((await attempt(11, "203.0.113.11")).state, "hold_limit");
assert(!links.has(requests[11].token));
assert.equal(
  (await call({ op: "cancel", token: requests[1].token })).state,
  "released",
);
assert.equal((await attempt(11, "203.0.113.11")).status, 200);
await one("select public.online_booking('expire','{}')");
assert.equal(
  (
    await one(
      "select count(*)::int n from gt_internal.online_bookings where hold_network is not null",
    )
  ).n,
  10,
);
console.log(
  "Unpaid hold caps, retry, expiry, cancellation and network cleanup passed",
);
await db.close();
console.log(
  "Online booking Sandbox access, rates, permissions, holds, expiry, conflict, payment verification, replay, review, late notifications, extra payments, hold release and confirmation emails passed",
);
