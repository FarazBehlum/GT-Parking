// The live booking connection against real Postgres: sign-in, encryption, permissions
// and competing customers. Windows only, run by hand. Creates and removes a local
// cluster with a one-time password. Never accepts a database address.
//   npm run test:book && node tests/postgres-booking.mjs
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { appendFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import {
  closePool,
  limitedCall,
  poolOptions,
} from "../.local-book/book/api/database.js";
import { verifier } from "../tools/scram-verifier.mjs";
import {
  bookingAlerts,
  bookingInstall,
  bookingUninstall,
  bootstrapBookings,
  receiverInstall,
} from "./booking-fixture.mjs";
import { certificates, limitedAdministrator } from "./local-cluster.mjs";

const tools = join(homedir(), "AppData", "Local", "GT Parking", "pg-rehearsal");
const { Client } = createRequire(import.meta.url)("pg");
const bin = join(
  tools,
  "node_modules/@embedded-postgres/windows-x64/native/bin",
);
const dir = mkdtempSync(join(tmpdir(), "gt-booking-"));
const data = join(dir, "data");
const password = randomBytes(32).toString("hex");
const webPassword = randomBytes(32).toString("hex");
const port = 55800 + randomBytes(1)[0];
const run = (name, ...args) =>
  execFileSync(join(bin, name + ".exe"), args, {
    windowsHide: true,
    stdio: "ignore",
  });
const clients = [];
const connect = async (options) => {
  const client = new Client({
    host: "127.0.0.1",
    port,
    database: "postgres",
    ...options,
  });
  await client.connect();
  client.on("error", () => {});
  clients.push(client);
  return client;
};
let started = false;
try {
  writeFileSync(join(dir, "pw"), password);
  run(
    "initdb",
    "-D",
    data,
    "-U",
    "cluster_admin",
    "-A",
    "scram-sha-256",
    "--pwfile=" + join(dir, "pw"),
    "--locale=C",
    "-E",
    "UTF8",
    "--no-sync",
  );
  const tls = certificates(dir);
  appendFileSync(join(data, "postgresql.conf"), tls.settings);
  run(
    "pg_ctl",
    "-D",
    data,
    "-o",
    `-p ${port} -h 127.0.0.1`,
    "-l",
    join(dir, "log"),
    "-w",
    "start",
  );
  started = true;
  await limitedAdministrator(
    await connect({ user: "cluster_admin", password }),
    password,
  );
  const admin = await connect({ user: "postgres", password });
  await bootstrapBookings({ exec: (sql) => admin.query(sql) });
  await admin.query("grant anon,authenticated,service_role to postgres");
  await admin.query(receiverInstall);
  // Without superuser rights: refuses a stray grant, undoes cleanly, installs again.
  const state = async () =>
    (
      await admin.query(`select
        (select jsonb_agg(jsonb_build_array(p.oid::regprocedure::text,p.proacl::text,p.proowner,md5(pg_get_functiondef(p.oid))) order by p.oid) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname !~ '^(pg_|information)' and p.prokind='f') as functions,
        (select jsonb_agg(rolname order by rolname) from pg_roles) as roles`)
    ).rows[0];
  const before = await state();
  await admin.query(
    "create view public.stray as select 1 as x; grant select on public.stray to public",
  );
  await assert.rejects(admin.query(bookingInstall), /can reach tables/);
  await admin.query("rollback");
  await admin.query("drop view public.stray");
  await admin.query(bookingInstall);
  await assert.rejects(admin.query(bookingInstall), /already exists/);
  await admin.query("rollback");
  await admin.query(bookingUninstall);
  assert.deepEqual(await state(), before);
  await admin.query(bookingInstall);
  await admin.query(bookingAlerts);
  await admin.query(bookingUninstall);
  assert.deepEqual(await state(), before);
  await admin.query(bookingInstall);
  await admin.query(bookingAlerts);

  const database = { host: "127.0.0.1", ca: tls.ca, password: webPassword };
  const call = (op, p) => limitedCall(database, op, p, port);
  const refuses = async (change, expected) => {
    await closePool();
    await assert.rejects(
      limitedCall({ ...database, ...change }, "expired", {}, port),
      expected,
    );
    await closePool();
  };
  await refuses({}, { code: "28P01" });
  await admin.query(
    `alter role gt_booking_web password '${verifier(webPassword)}'`,
  );
  await refuses({ password: "wrong" }, { code: "28P01" });
  await refuses({ ca: tls.otherCa }, /certificate/);
  assert.deepEqual(await call("expired", {}), []);

  const web = await connect(poolOptions(database, port));
  const denied = [
    "set role gt_booking_owner",
    "set role service_role",
    "set role postgres",
    "select * from auth.users",
    "select * from public.customers",
    "select * from public.employees",
    "select * from public.payments",
    "select guest from gt_internal.online_bookings",
    "select * from gt_receiver.square_events",
    "select * from gt_internal.booking_alerts",
    "select gt_internal.booking_alert('alert_due','{}')",
    "insert into public.payments default values",
    "delete from public.rentals where false",
    "update gt_internal.online_bookings set state='confirmed' where false",
    "select public.online_booking('paid','{}')",
    "select gt_internal.online_booking('paid','{}')",
    "select gt_receiver.record_payment('a','a','payment.updated','PENDING',null,false,null,null,null,null)",
    "create table public.unwanted(id int)",
    "create table gt_booking.unwanted(id int)",
  ];
  for (const sql of denied)
    await assert.rejects(web.query(sql), { code: "42501" }, sql);
  for (const op of ["paid", "refunded"])
    await assert.rejects(call(op, {}), { code: "22023" });

  // Two customers want the last space at the same moment.
  const actor = randomUUID();
  await admin.query("insert into auth.users(id) values ($1)", [actor]);
  await admin.query(
    "insert into employees(id,name,role) values ($1,'Online reservations','disabled')",
    [actor],
  );
  await admin.query("update spaces set blocked='Testing' where id<>2");
  const hold = (i) =>
    call("limited_hold", {
      actor,
      token: randomUUID(),
      network: String(i).repeat(64),
      plan: "daily",
      arrival: "2035-03-01",
      departure: "2035-03-02",
      rates: { daily: 3000, monthly: 75000 },
      cents: 3000,
      guest: {
        name: "Test Driver " + i,
        phone: "954555012" + i,
        vehicle: "Bobtail",
        plate: "RACE" + i,
        email: "driver@example.com",
      },
    });
  const results = await Promise.all([1, 2, 3, 4].map(hold));
  assert.equal(results.filter((r) => r.cents === 3000).length, 1);
  assert.equal(results.filter((r) => r.state === "full").length, 3);

  // A paid booking queues one alert. Overlapping cleanup runs claim it once.
  const { token } = (
    await admin.query(
      "select token from gt_internal.online_bookings where state='pending'",
    )
  ).rows[0];
  await call("attach", { token, order: "order1", link: "link1" });
  const { state: paid } = (
    await admin.query(
      "select gt_internal.online_booking('paid',$1)->>'state' as state",
      [{ order: "order1", payment: "payment1", cents: 3000, currency: "USD" }],
    )
  ).rows[0];
  assert.equal(paid, "confirmed");
  const claims = await Promise.all(
    [1, 2, 3, 4].map(() => call("alert_due", {})),
  );
  const [alert, ...rest] = claims.flat();
  assert.equal(rest.length, 0);
  assert.deepEqual(Object.keys(alert).sort(), [
    "arrival",
    "cents",
    "departure",
    "plan",
    "rental",
    "space",
  ]);
  assert.deepEqual(await call("alert_sent", { rental: alert.rental }), {
    ok: true,
  });
  assert.deepEqual(await call("alert_sent", { rental: alert.rental }), {
    ok: false,
  });

  // A dropped connection fails that request only.
  await admin.query(
    "select pg_terminate_backend(pid) from pg_stat_activity where usename='gt_booking_web'",
  );
  await new Promise((done) => setTimeout(done, 200));
  assert.deepEqual(await call("expired", {}), []);
  console.log(
    `Encrypted booking sign-in, ${denied.length} denials, undo, four competing customers, single alerts and recovery passed`,
  );
} finally {
  for (const client of clients) client.on("error", () => {});
  await Promise.allSettled([closePool(), ...clients.map((c) => c.end())]);
  if (started) run("pg_ctl", "-D", data, "-m", "fast", "-w", "stop");
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
}
