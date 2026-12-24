// The new-booking email alert, on fictional bookings with a simulated Square and
// Postmark. Sends nothing. The page runs as its limited login throughout.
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
import {
  bookingAlerts,
  bookingInstall,
  bookingUninstall,
  bootstrapBookings,
  receiverInstall,
} from "./booking-fixture.mjs";

const dir = mkdtempSync(join(tmpdir(), "gt-booking-alert-"));
try {
  const file = (name, value) => writeFileSync(join(dir, name), value);
  const actor = randomUUID();
  const origin = "https://book.gttruckparking.com";
  const cron = "c".repeat(40);
  file("production-token", "fictional-token");
  file("production-location", "fictional-location");
  file("booking-cron", cron);
  file("booking-db-password", "p".repeat(40));
  file("ca.crt", "-----BEGIN CERTIFICATE-----\nfictional");
  const off = {
    GT_BOOKING_MODE: "production",
    GT_BOOKING_ORIGIN: origin,
    GT_BOOKING_ACTOR_ID: actor,
    GT_BOOKING_DB_CA: join(dir, "ca.crt"),
    CREDENTIALS_DIRECTORY: dir,
    NEXT_PUBLIC_SUPABASE_URL: "https://aaaaaaaaaaaaaaaaaaaa.supabase.co",
  };
  const on = {
    ...off,
    GT_MAIL_FROM: "GT Truck Parking <alerts@example.com>",
    GT_ALERT_TO: "owner@example.com",
  };

  // Off until all three settings are present. A mistake never closes booking.
  assert.equal(settings(on).alert, null);
  file("postmark-token", "fictional-postmark-token");
  assert.deepEqual(settings(on).alert, {
    token: "fictional-postmark-token",
    from: on.GT_MAIL_FROM,
    to: on.GT_ALERT_TO,
  });
  assert.equal(settings(on).mail, null, "Customer emails stay off");
  for (const change of [
    { GT_MAIL_FROM: undefined },
    { GT_MAIL_FROM: "not an address" },
    { GT_ALERT_TO: undefined },
    { GT_ALERT_TO: "a@example.com, b@example.com" },
    { GT_ALERT_TO: "a@example.com\r\nBcc: b@example.com" },
  ])
    assert.equal(settings({ ...on, ...change }).alert, null);

  const db = new PGlite();
  await bootstrapBookings(db);
  await db.exec(receiverInstall);
  await assert.rejects(db.exec(bookingAlerts), /Install the booking access/);
  await db.exec("rollback");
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
  const one = async (sql, args) => (await db.query(sql, args)).rows[0];
  const limited = async (op, p) =>
    (
      await as(
        "gt_booking_web",
        "select gt_booking.request($1,$2::jsonb) as result",
        [op, JSON.stringify(p)],
      )
    ).result;

  const mails = [];
  let postmark = () => Response.json({ ErrorCode: 0, MessageID: "m" });
  const send = async (url, options) => {
    assert.equal(url, "https://api.postmarkapp.com/email");
    assert.equal(
      options.headers["X-Postmark-Server-Token"],
      "fictional-postmark-token",
    );
    mails.push(JSON.parse(options.body));
    return postmark();
  };
  const cleanup = async (env = on) => {
    const response = await bookingRequest(
      new Request(origin + "/book/api?cleanup", {
        method: "POST",
        headers: { authorization: "Bearer " + cron },
      }),
      settings(env),
      send,
      limited,
    );
    return { status: response.status, ...(await response.json()) };
  };
  let count = 0;
  // Holds, attaches and pays for one fictional stay, as the page and receiver do.
  const book = async (month, paidCents = 6000, plan = "daily") => {
    const n = ++count;
    const token = randomUUID();
    const hold = await limited("limited_hold", {
      actor,
      token,
      network: String(n % 10).repeat(64),
      plan,
      arrival: `2035-${month}-01`,
      departure: plan === "monthly" ? `2035-${month}-30` : `2035-${month}-03`,
      rates: { daily: 3000, monthly: 6000 },
      cents: 6000,
      guest: {
        name: "Private Driver",
        phone: "954555013" + n,
        vehicle: "Bobtail",
        plate: "SECRET" + n,
        email: "driver@example.com",
      },
    });
    assert.equal(hold.cents, 6000, JSON.stringify(hold));
    await limited("attach", { token, order: "order" + n, link: "link" + n });
    const pay = () =>
      as(
        "gt_payment_receiver",
        "select gt_receiver.record_payment($1,$2,'payment.updated','COMPLETED',$3,true,$4,'USD',now(),null) as v",
        [randomUUID(), "payment" + n, "order" + n, paidCents],
      );
    const { v } = await pay();
    await pay();
    const { rental } = await one(
      "select rental from gt_internal.online_bookings where token=$1",
      [token],
    );
    return {
      state: v,
      rental,
      number: "CNF-" + String(rental).padStart(6, "0"),
    };
  };
  const alert = (rental) =>
    one("select * from gt_internal.booking_alerts where rental=$1", [rental]);
  const notes = async () =>
    (await db.query("select note from desk_items where kind='handover'")).rows;
  const dueNow = () =>
    db.exec("update gt_internal.booking_alerts set next_try=now()");

  // Before the access change the page cannot reach alerts, and cleanup still works.
  const error = console.error;
  const logged = [];
  console.error = (...line) => logged.push(line.join(" "));
  const first = await book("03");
  assert.equal(first.state, "confirmed");
  assert.deepEqual(
    [(await cleanup()).status, mails.length, liveHealth().status],
    [200, 0, 200],
  );
  assert.equal(logged.length, 1);

  await db.exec(bookingAlerts);
  await db.exec(bookingAlerts);
  await db.exec(bookingUninstall);
  await db.exec(bookingInstall);
  await db.exec(bookingAlerts);
  for (const op of ["paid", "refunded", "hold", "due", "sent", "", null])
    await assert.rejects(limited(op, {}), /Unsupported booking request/);
  for (const sql of [
    "select * from gt_internal.booking_alerts",
    "select gt_internal.booking_alert('alert_due','{}')",
  ])
    for (const role of [
      "gt_booking_web",
      "anon",
      "authenticated",
      "service_role",
    ])
      await assert.rejects(as(role, sql), /permission denied/, role + sql);

  // Alerts off: nothing is sent and the booking waits.
  assert.equal((await cleanup(off)).alerted, 0);
  assert.equal(mails.length, 0);

  // One email per paid booking, however many notices Square sends.
  assert.equal((await cleanup()).alerted, 1);
  assert.equal((await cleanup()).alerted, 0);
  assert.equal(mails.length, 1);
  const [mail] = mails;
  assert.equal(mail.To, "owner@example.com");
  assert.equal(mail.From, on.GT_MAIL_FROM);
  assert.match(mail.Subject, new RegExp("New online booking " + first.number));
  for (const text of [
    first.number,
    "Space: 2",
    "Plan: Daily",
    "Arrival: Thursday, March 1, 2035",
    "Departure: Saturday, March 3, 2035",
    "Paid: $60.00",
  ])
    assert.ok(mail.TextBody.includes(text), text);
  assert.doesNotMatch(
    JSON.stringify(mail),
    /Private|Driver|954555|SECRET|driver@/,
    "No customer details leave the system",
  );
  assert.ok((await alert(first.rental)).sent_at);

  // A payment that confirms no space already leaves a shift note, not an alert.
  assert.equal((await book("04", 1)).state, "review");
  assert.equal((await cleanup()).alerted, 0);
  assert.equal((await notes()).length, 1);

  // Failures never affect the booking, cleanup or health, and are retried.
  const second = await book("05");
  assert.equal(second.state, "confirmed");
  for (const fail of [
    () => Response.json({ ErrorCode: 10 }, { status: 401 }),
    () => new Response("down", { status: 503 }),
    () => {
      throw Error("unreachable");
    },
  ]) {
    postmark = fail;
    await dueNow();
    const run = await cleanup();
    assert.deepEqual([run.status, run.alerted], [200, 0]);
    assert.equal(liveHealth().status, 200);
    const sent = mails.length;
    await cleanup();
    assert.equal(mails.length, sent, "Waits before trying again");
  }
  assert.equal((await alert(second.rental)).attempts, 3);
  postmark = () => Response.json({ ErrorCode: 0, MessageID: "m" });
  await dueNow();
  assert.equal((await cleanup()).alerted, 1);

  // Six failed tries, or an address Postmark refuses, leave one shift note.
  const third = await book("06", 6000, "monthly");
  postmark = () => new Response("down", { status: 503 });
  for (let i = 0; i < 8; i++) {
    await dueNow();
    await cleanup();
  }
  assert.equal((await alert(third.rental)).attempts, 6);
  assert.equal((await alert(third.rental)).state, "failed");
  assert.match(mails.at(-1).TextBody, /Plan: Monthly/);
  const fourth = await book("07");
  postmark = () => Response.json({ ErrorCode: 406 }, { status: 422 });
  await cleanup();
  await dueNow();
  await cleanup();
  assert.equal((await alert(fourth.rental)).attempts, 1);
  const left = (await notes()).map((n) => n.note);
  assert.equal(left.length, 3);
  assert.ok(left[1].includes(third.number) && left[2].includes(fourth.number));

  console.error = error;
  assert.doesNotMatch(
    logged.join(),
    /Private|Driver|954|SECRET|fictional|owner@/,
    "Logs name no one",
  );
  // Booking still works without the alert table's help: nothing else changed.
  const { stays } = await one(
    "select count(*)::int as stays from payments where employee=$1",
    [actor],
  );
  assert.equal(stays, 4);
  await db.close();
  console.log("New-booking email alert passed on fictional bookings");
} finally {
  rmSync(dir, { recursive: true, maxRetries: 3 });
}
