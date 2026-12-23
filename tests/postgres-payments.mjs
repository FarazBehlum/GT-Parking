import { parseCredentials } from "../tools/receiver-credentials.mjs";
import { fixture } from "./receiver-credentials.mjs";
import {
  bootstrapBookings,
  receiverInstall,
  receiverInstallOnly,
  receiverUninstall,
} from "./booking-fixture.mjs";
import { certificates, limitedAdministrator } from "./local-cluster.mjs";
import {
  check,
  checkDatabase,
  databaseOptions,
  serve,
} from "../tools/payment-receiver.mjs";
import { verifier } from "../tools/scram-verifier.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { appendFileSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";

import { reconciler } from "../tools/payment-reconciliation.mjs";

// Never accept a database URL. Create a new local cluster with a one-time password.
const tools = join(homedir(), "AppData", "Local", "GT Parking", "pg-rehearsal");
const { Client, Pool } = createRequire(join(tools, "package.json"))("pg");
const bin = join(
  tools,
  "node_modules/@embedded-postgres/windows-x64/native/bin",
);
const dir = mkdtempSync(join(tmpdir(), "gt-payments-"));
const data = join(dir, "data");
const password = randomBytes(32).toString("hex");
const port = 55500 + randomBytes(1)[0];
const run = (name, ...args) =>
  execFileSync(join(bin, name + ".exe"), args, {
    windowsHide: true,
    stdio: "ignore",
  });
let started = false;
async function checkPermissions(client) {
  await checkDatabase(client);
  const {
    rows: [role],
  } = await client.query(`
    select session_user as login, current_user as active, rolsuper,rolbypassrls,
      rolcreaterole,rolcreatedb,rolreplication
    from pg_roles where rolname=current_user`);
  assert.deepEqual(role, {
    login: "gt_payment_receiver",
    active: "gt_payment_receiver",
    rolsuper: false,
    rolbypassrls: false,
    rolcreaterole: false,
    rolcreatedb: false,
    rolreplication: false,
  });
  const tables = await client.query(`
    select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname in ('public','gt_internal','auth','gt_receiver','gt_links')
    and c.relkind in ('r','p','v','m','f') and has_schema_privilege(n.oid,'USAGE')
    and (has_any_column_privilege(c.oid,'SELECT,INSERT,UPDATE,REFERENCES')
         or has_table_privilege(c.oid,'DELETE,TRUNCATE,TRIGGER'))`);
  assert.deepEqual(tables.rows, []);
  const routines = await client.query(`
    select n.nspname||'.'||p.proname as routine from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname in ('public','gt_internal','auth','gt_receiver','gt_links')
    and p.prosecdef and has_schema_privilege(n.oid,'USAGE')
    and has_function_privilege(p.oid,'EXECUTE') order by 1`);
  assert.deepEqual(routines.rows, [{ routine: "gt_receiver.record_payment" }]);
  const denied = [
    "set role gt_receiver_owner",
    "set role service_role",
    "set role postgres",
    "select * from auth.users",
    "select * from public.employees",
    "select * from public.customers",
    "select * from public.rentals",
    "select * from public.payments",
    "select guest from gt_internal.online_bookings",
    "select * from gt_receiver.square_events",
    "delete from gt_receiver.square_payment_orders where false",
    "update gt_receiver.square_events set outcome='confirmed' where false",
    "update public.payments set amount=0 where false",
    "insert into public.payments default values",
    "delete from public.rentals where false",
    "update gt_internal.online_bookings set state='confirmed' where false",
    "select public.online_booking('expire','{}')",
    "select gt_internal.online_booking('expire','{}')",
    "create table gt_receiver.unwanted(id int)",
    "create table public.unwanted(id int)",
  ];
  for (const sql of denied)
    await assert.rejects(client.query(sql), { code: "42501" }, sql);
  await assert.rejects(
    client.query(`select gt_receiver.record_payment(
    'bad','bad','expire','COMPLETED','order1',true,42000,'USD',now(),null)`),
    { code: "22023" },
  );
  console.log(
    denied.length,
    "permission denials and invalid operation verified",
  );
}

const clients = [];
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
    "-p " + port + " -h 127.0.0.1",
    "-l",
    join(dir, "log"),
    "-w",
    "start",
  );
  started = true;
  const superuser = new Client({
    host: "127.0.0.1",
    port,
    password,
    user: "cluster_admin",
    database: "postgres",
  });
  await superuser.connect();
  await limitedAdministrator(superuser, password);
  await superuser.end();
  const credentials = parseCredentials((name) =>
    name === "receiver-db-password"
      ? randomBytes(32).toString("hex")
      : fixture[name],
  );
  const receiverPassword = credentials.password;
  for (let i = 0; i < 3; i++) {
    if (i === 1) {
      await bootstrapBookings({ exec: (sql) => clients[0].query(sql) });
      const admin = clients[0];
      // Supabase gives its administrator these memberships.
      await admin.query("grant anon,authenticated,service_role to postgres");
      const state = async () =>
        (
          await admin.query(`select
            (select jsonb_agg(to_jsonb(p) order by p.policyname) from pg_policies p) as policies,
            (select jsonb_agg(jsonb_build_array(c.oid::regclass::text,c.relacl::text,c.relowner) order by c.oid) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','gt_internal','gt_links')) as tables,
            (select jsonb_agg(jsonb_build_array(p.oid::regprocedure::text,p.proacl::text,p.proowner,md5(pg_get_functiondef(p.oid))) order by p.oid) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','gt_internal','gt_links') and p.prokind='f') as functions,
            (select jsonb_agg(rolname order by rolname) from pg_roles) as roles`)
        ).rows[0];
      const before = await state();
      const refuse = async (sql, message) => {
        await assert.rejects(admin.query(sql), message);
        await admin.query("rollback");
      };
      await refuse(
        "begin;" + receiverInstallOnly,
        /differs from the rehearsed/,
      );
      await refuse(receiverInstallOnly, /Run inside a transaction|differs/);
      assert.deepEqual(await state(), before);
      await admin.query(receiverInstall);
      await refuse(receiverInstall, /already exists/);
      await admin.query(receiverUninstall);
      assert.deepEqual(await state(), before);
      await admin.query(receiverInstall);
      console.log(
        "Install, undo and refusals verified without superuser rights",
      );
      const unset = new Client({
        host: "127.0.0.1",
        port,
        user: "gt_payment_receiver",
        password: receiverPassword,
        database: "postgres",
        ssl: { ca: tls.ca },
      });
      await assert.rejects(unset.connect(), { code: "28P01" });
      await admin.query(
        "alter role gt_payment_receiver password '" +
          verifier(receiverPassword) +
          "'",
      );
    }
    const c = new Client({
      host: "127.0.0.1",
      port,
      password: i ? receiverPassword : password,
      user: i ? "gt_payment_receiver" : "postgres",
      database: "postgres",
      ssl: i ? { ca: tls.ca } : false,
      connectionTimeoutMillis: 5000,
    });
    await c.connect();
    clients.push(c);
    await c.query("set statement_timeout='15s'; set timezone='UTC'");
  }
  const [observer, a, b] = clients;
  assert.equal(new Set(clients.map((c) => c.processID)).size, 3);
  const query = async (sql, args) => (await observer.query(sql, args)).rows;
  console.log(
    "PostgreSQL",
    (await query("show server_version"))[0].server_version,
    "three independent sessions",
  );
  await checkPermissions(a);
  await checkPermissions(b);
  for (const role of ["anon", "authenticated", "service_role"]) {
    await observer.query("set role " + role);
    await assert.rejects(
      observer.query(
        "select gt_receiver.record_payment('x','x','payment.updated','PENDING',null,false,null,null,null,null)",
      ),
      { code: "42501" },
    );
    await observer.query("reset role");
  }
  const actor = randomUUID();
  await query("insert into auth.users(id) values ($1)", [actor]);
  await query(
    "insert into employees(id,name,role) values ($1,'Online reservations','disabled')",
    [actor],
  );
  for (let i = 1; i <= 7; i++) {
    await query(
      `insert into gt_internal.online_bookings
  (token,space,first_day,last_day,plan,cents,guest,actor,order_id,link_id)
  values (gen_random_uuid(),2,date '2035-01-01'+$1::int*20,date '2035-01-15'+$1::int*20,'daily',42000,$2,$3,$4,$5)`,
      [
        i,
        JSON.stringify({
          name: "Test Driver",
          phone: "954555012" + i,
          vehicle: "Bobtail",
          plate: "RACE" + i,
        }),
        actor,
        "order" + i,
        "link" + i,
      ],
    );
  }
  const location = "fixture";
  function deliver(client, [eventId, paymentId, order, refund], gate) {
    const db = {
      transaction: async (work) => {
        await client.query("begin");
        try {
          const result = await work(client);
          if (gate) await gate();
          await client.query("commit");
          return result;
        } catch (error) {
          await client.query("rollback");
          throw error;
        }
      },
    };
    const getPayment = async (id) => ({
      id,
      order_id: "order" + order,
      location_id: location,
      status: "COMPLETED",
      created_at: new Date().toISOString(),
      total_money: { amount: 42000, currency: "USD" },
      refunded_money: refund ? { amount: 100, currency: "USD" } : undefined,
    });
    return reconciler({ db, location, getPayment })({
      eventId,
      paymentId,
      type: "payment.updated",
    });
  }
  async function race(label, first, second, expected, abort = false) {
    let pending;
    const firstResult = await deliver(a, first, async () => {
      pending = deliver(b, second).catch((e) => e);
      for (let attempt = 0; attempt < 200; attempt++) {
        const [row] = await query(
          "select $1::int=any(pg_blocking_pids($2::int)) as blocked",
          [a.processID, b.processID],
        );
        if (row.blocked) {
          if (abort) throw Error("forced rollback");
          return;
        }
        await wait(10);
      }
      throw Error("No lock contention observed: " + label);
    }).catch((e) => {
      if (abort && e.message === "forced rollback") return "rollback";
      throw e;
    });
    const next = await pending;
    assert.deepEqual(
      [firstResult, next instanceof Error ? next.message : next],
      expected,
      label,
    );
    console.log(label, "lock wait verified", ...expected);
  }
  await race(
    "same event",
    ["e1", "p1", 1],
    ["e1", "p1", 1],
    ["confirmed", "duplicate"],
  );
  await race(
    "same payment",
    ["e2", "p2", 2],
    ["e3", "p2", 2],
    ["confirmed", "confirmed"],
  );
  await race(
    "second payment",
    ["e4", "p3", 3],
    ["e5", "extra", 3],
    ["confirmed", "review"],
  );
  await race(
    "rollback retry",
    ["e6", "p4", 4],
    ["e6", "p4", 4],
    ["rollback", "confirmed"],
    true,
  );
  await race(
    "payment reused",
    ["e7", "p5", 5],
    ["e8", "p5", 6],
    ["confirmed", "Payment reconciliation incomplete"],
  );
  await race(
    "event reused",
    ["e9", "p7", 7],
    ["e9", "different", 6],
    ["confirmed", "Payment reconciliation incomplete"],
  );
  await race(
    "refund updates",
    ["e10", "p1", 1, true],
    ["e11", "p1", 1, true],
    ["refund_review", "refund_review"],
  );
  const rows =
    await query(`select b.order_id,b.state,b.payment_id,count(p.id)::int receipts,coalesce(sum(p.amount),0)::int total
 from gt_internal.online_bookings b left join payments p on p.rental=b.rental
 group by b.order_id,b.state,b.payment_id order by b.order_id`);
  assert.deepEqual(
    rows,
    Array.from({ length: 7 }, (_, i) => ({
      order_id: "order" + (i + 1),
      state: i === 5 ? "pending" : "confirmed",
      payment_id: i === 5 ? null : "p" + (i + 1),
      receipts: i === 5 ? 0 : 1,
      total: i === 5 ? 0 : 420,
    })),
  );
  const count = async (table) =>
    (await query("select count(*)::int n from " + table))[0].n;
  assert.equal(await count("payments where employee='" + actor + "'"), 6);
  assert.equal(await count("gt_receiver.square_events"), 10);
  assert.equal(
    await count("gt_receiver.square_events where outcome='processing'"),
    0,
  );
  assert.equal(await count("gt_internal.online_extra_payments"), 1);
  assert.equal(
    await count(
      "desk_items where note like 'Review extra online payment extra%'",
    ),
    1,
  );
  assert.equal(
    await count(
      "desk_items where note like 'Check Square refund for online payment p1%'",
    ),
    1,
  );
  console.log(
    "Six advances, $2520, one extra payment review and one refund review verified",
  );
  await assert.rejects(query(receiverUninstall), /Payment history exists/);
  await query("rollback");

  // The finished program, over HTTP, with a simulated Square.
  await a.end();
  await b.end();
  const options = databaseOptions({
    host: "127.0.0.1",
    port,
    ca: tls.ca,
    password: receiverPassword,
  });
  const payments = new Map();
  const request = async (url, { headers }) => {
    assert.equal(headers.Authorization, "Bearer " + credentials.token);
    const [kind, id] = new URL(url).pathname.split("/").slice(2);
    if (kind === "locations")
      return Response.json({
        location: {
          id,
          merchant_id: credentials.merchant,
          status: "ACTIVE",
          currency: "USD",
        },
      });
    return payments.has(id)
      ? Response.json({ payment: payments.get(id) })
      : new Response("{}", { status: 404 });
  };
  for (const change of [
    { ssl: { ...options.ssl, ca: tls.otherCa } },
    { password: "wrong" },
  ]) {
    const pool = new Pool({ ...options, ...change });
    await assert.rejects(check({ credentials, pool, request }), {
      message: "database",
    });
    await pool.end();
  }
  const events = () => count("gt_receiver.square_events");
  const earlier = await events();
  const pool = new Pool(options);
  pool.on("error", () => {});
  const entries = [];
  let state;
  const { server, stop } = await serve({
    credentials,
    pool,
    request,
    port: 0,
    log: (entry) => entries.push(entry),
    save: (next) => (state = next),
  });
  assert.equal(await events(), earlier, "Startup wrote to the database");
  const pay = (id, order) =>
    payments.set(id, {
      id,
      order_id: order,
      location_id: credentials.location,
      status: "COMPLETED",
      created_at: new Date().toISOString(),
      total_money: { amount: 42000, currency: "USD" },
      note: "GT Parking online reservation",
    });
  const notify = async (expected, event_id, id, signed = true) => {
    const body = JSON.stringify({
      event_id,
      merchant_id: credentials.merchant,
      type: "payment.updated",
      data: {
        type: "payment",
        id,
        object: { payment: { id, location_id: credentials.location } },
      },
    });
    const route = "/book/api?webhook";
    const signature = createHmac(
      "sha256",
      signed ? credentials.signingKey : "x",
    )
      .update("https://book.gttruckparking.com" + route + body)
      .digest("base64");
    const response = await fetch(
      "http://127.0.0.1:" + server.address().port + route,
      {
        method: "POST",
        body,
        headers: { "x-square-hmacsha256-signature": signature },
      },
    );
    assert.equal(response.status, expected, event_id);
  };
  pay("p6", "order6");
  await notify(403, "forged", "p6", false);
  await notify(503, "unknown", "made-up");
  assert.equal(await events(), earlier);
  assert.equal(state.failures, 1);
  await Promise.all([1, 2, 3, 4].map(() => notify(200, "live", "p6")));
  assert.equal(await events(), earlier + 1);
  assert.equal(await count("payments where employee='" + actor + "'"), 7);
  // Drop the program's own connections. It must fail safely, then recover.
  await query(
    "select pg_terminate_backend(pid) from pg_stat_activity where usename='gt_payment_receiver'",
  );
  await wait(200);
  await notify(200, "later", "p6");
  await query("alter role gt_payment_receiver nologin");
  await query(
    "select pg_terminate_backend(pid) from pg_stat_activity where usename='gt_payment_receiver'",
  );
  await wait(200);
  for (const id of ["down1", "down2", "down3"]) await notify(503, id, "p6");
  assert.equal(state.failures, 3);
  await query("alter role gt_payment_receiver login");
  await notify(200, "down1", "p6");
  assert.equal(state.failures, 0);
  assert.equal(await count("payments where employee='" + actor + "'"), 7);
  await stop();
  assert.deepEqual([...new Set(entries.flatMap(Object.keys))].sort(), [
    "event",
    "outcome",
    "time",
  ]);
  assert.doesNotMatch(JSON.stringify(entries), /42000|Test Driver|fictional/);
  console.log(
    "Finished receiver passed encrypted startup, forged, unknown, duplicate, outage and recovery checks",
  );
} finally {
  await Promise.allSettled(clients.map((c) => c.end()));
  if (started) run("pg_ctl", "-D", data, "-m", "fast", "-w", "stop");
  rmSync(dir, { recursive: true, maxRetries: 3 });
}
