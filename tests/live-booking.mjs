// The live booking server against fictional Postgres data and a simulated Square.
// Runs as the limited login, so any step needing more access fails here. Real
// sign-in and encryption are in postgres-booking.mjs.
import { PGlite } from "@electric-sql/pglite";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  bookingRequest,
  liveHealth,
  settings,
} from "../.local-book/book/api/service.js";
import options from "../.local-book/book/options.js";
import { formatInTimeZone } from "date-fns-tz";
import {
  bookingInstall,
  bookingInstallOnly,
  bookingUninstall,
  bootstrapBookings,
  receiverInstall,
} from "./booking-fixture.mjs";

const net = options.onlineRates.daily;
const rate = options.taxedRates(
  formatInTimeZone(new Date(), "America/New_York", "yyyy-MM-dd"),
).daily;
const dir = mkdtempSync(join(tmpdir(), "gt-live-booking-"));
try {
  const file = (name, value) => writeFileSync(join(dir, name), value);
  const actor = randomUUID();
  const origin = "https://book.gttruckparking.com";
  const secrets = {
    "production-token": "fictional-token",
    "production-location": "fictional-location",
    "booking-cron": "c".repeat(40),
    "booking-db-password": "p".repeat(40),
    "ca.crt": "-----BEGIN CERTIFICATE-----\nfictional",
  };
  for (const [name, value] of Object.entries(secrets)) file(name, value);
  const env = {
    GT_BOOKING_MODE: "production",
    GT_BOOKING_ORIGIN: origin,
    GT_BOOKING_ACTOR_ID: actor,
    GT_BOOKING_DB_CA: join(dir, "ca.crt"),
    GT_BOOKING_PAUSE_FILE: join(dir, "paused"),
    CREDENTIALS_DIRECTORY: dir,
    NEXT_PUBLIC_SUPABASE_URL: "https://aaaaaaaaaaaaaaaaaaaa.supabase.co",
    // Never picked up in live mode, even if someone sets them.
    GT_SQUARE_ACCESS_TOKEN: "ignored",
    GT_BOOKING_SUPABASE_KEY: "ignored",
    GT_POSTMARK_TOKEN: "ignored",
    GT_MAIL_FROM: "ignored@example.com",
  };
  const cfg = settings(env);
  assert.equal(cfg.token, "fictional-token");
  assert.equal(cfg.database.host, "db.aaaaaaaaaaaaaaaaaaaa.supabase.co");
  assert.equal(cfg.mail, null);
  assert.equal(cfg.secret + cfg.signing + cfg.db, "");
  assert.doesNotMatch(JSON.stringify(cfg), /ignored/);
  for (const change of [
    { CREDENTIALS_DIRECTORY: undefined },
    { GT_BOOKING_DB_CA: join(dir, "missing") },
    { GT_BOOKING_ACTOR_ID: "someone" },
    { GT_BOOKING_ORIGIN: "http://book.gttruckparking.com" },
    { NEXT_PUBLIC_SUPABASE_URL: "https://example.com" },
  ])
    assert.equal(settings({ ...env, ...change }), null);
  for (const name of Object.keys(secrets)) {
    file(name, "");
    assert.equal(settings(env), null, name);
    file(name, secrets[name]);
  }

  const db = new PGlite();
  await bootstrapBookings(db);
  await db.exec(receiverInstall);
  await assert.rejects(db.exec("begin;" + bookingInstallOnly), /differs from/);
  await db.exec("rollback");
  await db.exec(bookingInstall);
  await db.exec(bookingUninstall);
  await db.exec(bookingInstall);
  await db.exec(`insert into auth.users(id) values ('${actor}');
    insert into employees(id,name,role) values ('${actor}','Online reservations','disabled');
    update spaces set blocked='Testing' where id<>2;`);
  const as = async (role, sql, args = []) => {
    await db.exec("set role " + role);
    try {
      return (await db.query(sql, args)).rows[0];
    } finally {
      await db.exec("reset role");
    }
  };
  const request = "select gt_booking.request($1,$2::jsonb) as result";
  // The page can never record a payment or refund, or reach the email queue.
  for (const op of ["paid", "refunded", "hold", "due", "", null])
    await assert.rejects(
      as("gt_booking_web", request, [op, "{}"]),
      /Unsupported booking request/,
    );
  for (const sql of [
    "select * from public.customers",
    "select * from gt_internal.online_bookings",
    "select gt_internal.online_booking('paid','{}')",
    "select public.online_booking('paid','{}')",
    "select gt_receiver.record_payment('a','a','payment.updated','PENDING',null,false,null,null,null,null)",
  ])
    await assert.rejects(as("gt_booking_web", sql), /permission denied/, sql);
  for (const role of [
    "anon",
    "authenticated",
    "service_role",
    "gt_payment_receiver",
  ])
    await assert.rejects(
      as(role, request, ["expire", "{}"]),
      /permission denied/,
    );

  let square = 200;
  const orders = new Map();
  const send = async (url, options = {}) => {
    const path = url.replace("https://connect.squareup.com/v2/", "");
    assert.notEqual(path, url, "Only live Square may be contacted");
    assert.equal(options.headers.Authorization, "Bearer fictional-token");
    if (square !== 200) return Response.json({}, { status: square });
    if (options.method === "POST") {
      const body = JSON.parse(options.body);
      assert.equal(body.quick_pay.location_id, "fictional-location");
      assert.equal(body.quick_pay.price_money.amount, rate);
      // Square's receipt states the tax.
      assert(
        body.quick_pay.name.endsWith(
          `includes $${((rate - net) / 100).toFixed(2)} Florida sales tax`,
        ),
      );
      assert.equal(
        body.checkout_options.redirect_url,
        origin + "/book?return=1",
      );
      const n = orders.size + 1;
      orders.set("order" + n, "OPEN");
      return Response.json({
        payment_link: {
          id: "link" + n,
          order_id: "order" + n,
          url: "https://square.link/u/" + n,
        },
      });
    }
    if (options.method === "DELETE") {
      const order = path.split("/").pop().replace("link", "order");
      orders.set(order, "CANCELED");
      return Response.json({ cancelled_order_id: order });
    }
    throw Error("Unexpected Square request");
  };
  const limited = async (op, p) =>
    (await as("gt_booking_web", request, [op, JSON.stringify(p)])).result;
  const call = async (body, query = "", headers = {}) => {
    const response = await bookingRequest(
      new Request(origin + "/book/api" + query, {
        method: "POST",
        headers: {
          origin,
          "Content-Type": "application/json",
          "x-real-ip": "192.0.2.10",
          ...headers,
        },
        body: JSON.stringify(body),
      }),
      settings(env),
      send,
      limited,
    );
    return { status: response.status, ...(await response.json()) };
  };
  const stay = {
    op: "availability",
    plan: "daily",
    arrival: "2035-03-01",
    departure: "2035-03-02",
  };
  const guest = {
    ...stay,
    op: "checkout",
    cents: rate,
    name: "Test Driver",
    phone: "954-555-0142",
    email: "driver@example.com",
    vehicle: "Bobtail",
    plate: "TEST42",
    accepted: true,
  };
  const token = randomUUID();
  assert.equal((await call(stay)).state, "available");
  const checkout = await call({ ...guest, token });
  assert.equal(checkout.url, "https://square.link/u/1");
  assert.equal((await call(stay)).state, "full");
  assert.equal((await call({ op: "status", token })).state, "pending");
  assert.equal((await call({ op: "cancel", token })).state, "released");
  assert.equal(orders.get("order1"), "CANCELED");

  // A paid checkout: only the receiver confirms it, and the page then shows it.
  const paid = randomUUID();
  await call({ ...guest, token: paid });
  for (const headers of [
    {},
    { "x-square-hmacsha256-signature": "a".repeat(44) },
  ])
    assert.equal(
      (await call({ type: "payment.updated" }, "?webhook", headers)).status,
      503,
    );
  assert.equal((await call({ op: "status", token: paid })).state, "pending");
  // Pausing refuses new customers and leaves this one alone.
  file("paused", "");
  assert.match((await call(stay)).error, /paused/);
  assert.equal((await call({ ...guest, token: randomUUID() })).status, 503);
  assert.equal(
    (
      await as(
        "gt_payment_receiver",
        `select gt_receiver.record_payment('event','payment','payment.updated','COMPLETED','order2',true,${rate},'USD',now(),null) as v`,
      )
    ).v,
    "confirmed",
  );
  const done = await call({ op: "status", token: paid });
  assert.equal(done.state, "confirmed");
  assert.equal(done.cents, rate);
  rmSync(join(dir, "paused"));

  // Cleanup, and what the health check sees.
  const cron = { authorization: "Bearer " + secrets["booking-cron"] };
  const expiring = randomUUID();
  const later = { arrival: "2035-04-01", departure: "2035-04-02" };
  await call({
    ...guest,
    ...later,
    token: expiring,
    phone: "9545550143",
    plate: "TEST43",
  });
  await db.exec(
    "update gt_internal.online_bookings set expires=now()-interval '1 minute' where state='pending'",
  );
  assert.equal(
    (await call({}, "?cleanup", { authorization: "Bearer wrong" })).status,
    403,
  );
  const start = Date.now();
  assert.equal(liveHealth(start + 200000).status, 503);
  const swept = await call({}, "?cleanup", cron);
  assert.deepEqual(
    [swept.status, swept.removed, swept.remaining, swept.emailed],
    [200, 1, 0, 0],
  );
  assert.equal(orders.get("order3"), "CANCELED");
  assert.equal(liveHealth().status, 200);
  const attempt = async (status, i) => {
    square = status;
    const result = await call(
      {
        ...guest,
        ...later,
        token: randomUUID(),
        phone: "95455502" + (10 + i),
        plate: "FAIL" + i,
      },
      "",
      { "x-real-ip": "192.0.2." + (20 + i) },
    );
    square = 200;
    assert.equal(result.status, 503);
    await db.exec(
      "update gt_internal.online_bookings set state='expired' where state='pending'",
    );
  };
  const logged = [];
  const error = console.error;
  console.error = (...line) => logged.push(line.join(" "));
  for (const i of [0, 1, 2, 3]) await attempt(400, i);
  assert.equal(
    liveHealth().status,
    200,
    "A rejected customer is not an outage",
  );
  for (const i of [4, 5, 6]) await attempt(401, i);
  assert.equal(liveHealth().status, 503);
  console.error = error;
  assert.equal(logged.length, 7);
  assert.doesNotMatch(logged.join(), /Driver|954|TEST|FAIL|fictional/);
  const {
    rows: [counts],
  } = await db.query(
    "select (select count(*)::int from payments where employee=$1) as payments, (select count(*)::int from gt_receiver.square_events) as events",
    [actor],
  );
  assert.deepEqual(counts, { payments: 1, events: 1 });
  await db.close();
  console.log(
    "Live booking settings, limited access, checkout, pause, cleanup and health passed",
  );
} finally {
  rmSync(dir, { recursive: true, maxRetries: 3 });
}
