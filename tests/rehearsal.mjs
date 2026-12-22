// Use only a fresh, disposable local cluster. No hosted connection parameters.
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import {
  mkdtempSync,
  readFileSync,
  writeFileSync,
  readdirSync,
  cpSync,
  unlinkSync,
} from "node:fs";
import assert from "node:assert/strict";

const root = resolve(process.argv[2]);
const { Client } = createRequire(join(root, "package.json"))("pg");
const bin = join(
  root,
  "node_modules",
  "@embedded-postgres",
  "windows-x64",
  "native",
  "bin",
);
const work = mkdtempSync(join(root, "run-"));
const data = join(work, "data"),
  restored = join(work, "restored");
const password = randomBytes(32).toString("hex");
const run = (cmd, ...args) =>
  execFileSync(join(bin, cmd + ".exe"), args, {
    cwd: work,
    windowsHide: true,
    stdio: "inherit",
  });
writeFileSync(join(work, "pw"), password);
try {
  run(
    "initdb",
    "-D",
    data,
    "-U",
    "postgres",
    "-A",
    "scram-sha-256",
    "--pwfile=pw",
    "--locale=C",
    "-E",
    "UTF8",
    "--no-sync",
  );
} finally {
  unlinkSync(join(work, "pw"));
}
const port = 55673;
async function cluster(dir, test) {
  const clients = [];
  run(
    "pg_ctl",
    "-D",
    dir,
    "-l",
    join(work, "server.log"),
    "-o",
    "-h 127.0.0.1 -p " + port,
    "-w",
    "start",
  );
  try {
    for (const n of [1, 2]) {
      const c = new Client({
        host: "127.0.0.1",
        port,
        database: "postgres",
        user: "postgres",
        password,
        ssl: false,
        statement_timeout: 15000,
      });
      await c.connect();
      clients.push(c);
      await c.query(
        "set demo.actor='00000000-0000-0000-0000-00000000000" + n + "'",
      );
    }
    await test(...clients);
  } finally {
    await Promise.all(clients.map((c) => c.end()));
    run("pg_ctl", "-D", dir, "-m", "fast", "-w", "stop");
  }
}
async function signIn(c) {
  // Simulate a verified Supabase session for each fictional employee.
  await c.query(`
    with session as (
      insert into auth.sessions (id, user_id, aal)
      values (gen_random_uuid(), auth.uid(), 'aal2') returning id
    )
    select set_config('demo.jwt', json_build_object('session_id',id,'aal','aal2')::text,false)
    from session
  `);
  await c.query("set role authenticated");
  await c.query("select employee_session('start')");
}
const snapshot = async (c) =>
  (await c.query("select parking('read','{}') as lot")).rows[0].lot;
async function commitAfterWait(owner, contender) {
  let blocked = false;
  for (let i = 0; i < 50 && !blocked; i++) {
    blocked = (
      await owner.query(
        "select pg_backend_pid() = any(pg_blocking_pids($1)) as waiting",
        [contender.processID],
      )
    ).rows[0].waiting;
    if (!blocked) await new Promise((r) => setTimeout(r, 50));
  }
  await owner.query("commit");
  assert.ok(blocked, "expected the competing write to wait for the lot lock");
}

const audit = async (c) =>
  (await c.query(readFileSync("tools/booking-audit.sql", "utf8"))).rows[0];
let before, beforeAudit;
await cluster(data, async (a, b) => {
  const sql = (f) => a.query(readFileSync(f, "utf8"));
  await sql("demo/bootstrap.sql");
  await a.query(`
    create role service_role;
    create table auth.sessions(id uuid primary key, user_id uuid, created_at timestamptz default now(), aal text, not_after timestamptz);
    create function auth.jwt() returns jsonb language sql as $$ select current_setting('demo.jwt')::jsonb $$;
  `);
  const migrations = readdirSync("supabase/migrations")
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const file of migrations) {
    await sql("supabase/migrations/" + file);
    if (file.endsWith("_date_only_stays.sql")) await sql("demo/seed.sql");
  }
  console.log("Loaded " + migrations.length + " migrations.");
  const actor = randomUUID(),
    token = randomUUID();
  await a.query("insert into auth.users(id) values($1)", [actor]);
  await a.query(
    "insert into employees(id,name,role) values($1,'Online reservations','disabled')",
    [actor],
  );
  for (const c of [a, b]) await signIn(c);
  const reserve = (c, id, space = 2, times = {}) =>
    c.query("select parking('reserve',$1) as booking", [
      JSON.stringify({
        space,
        name: "Rehearsal " + id,
        plate: "QA" + id,
        price: 90,
        terms: "advance",
        arrival: new Date(Date.now() + 3600000),
        departure: new Date(Date.now() + 7200000),
        ...times,
      }),
    ]);
  await a.query("begin");
  const first = (await reserve(a, 1)).rows[0].booking;
  const second = assert.rejects(reserve(b, 2), /already assigned/);
  await commitAfterWait(a, b);
  await second;
  before = await snapshot(a);
  assert.deepEqual(
    before.rentals.filter((r) => r.space === 2).map((r) => r.id),
    [first.rental],
  );
  console.log("Second employee waited and was refused the overlapping stay.");

  // Only the disposable database is involved. No Square or mail calls.
  const online = async (op, payload) =>
    (
      await a.query("select public.online_booking($1,$2) as result", [
        op,
        payload,
      ])
    ).rows[0].result;
  await a.query("reset role");
  await a.query("begin");
  await a.query("set local role service_role");
  const hold = await online("hold", {
    token,
    actor,
    plan: "daily",
    arrival: "2035-03-01",
    departure: "2035-03-02",
    rates: { daily: 3000 },
    cents: 3000,
    guest: {
      name: "Checkout test",
      plate: "WEBQA",
      vehicle: "Bobtail",
      phone: "5550101234",
    },
  });
  assert.equal(hold.cents, 3000);
  await a.query("reset role");
  const { space } = (
    await a.query(
      "select space from gt_internal.online_bookings where token=$1",
      [token],
    )
  ).rows[0];
  const conflict = assert.rejects(
    reserve(b, 3, space, {
      arrival: "2035-03-01T15:00:00Z",
      departure: "2035-03-01T18:00:00Z",
    }),
    /held during online checkout/,
  );
  await commitAfterWait(a, b);
  await conflict;
  const held = await audit(a);
  assert.equal(Number(held.active_holds), 1);
  assert.equal(Number(held.gross_cents), 0);

  const order = "rehearsal-order";
  await a.query("set role service_role");
  await online("attach", { token, order, link: "rehearsal-link" });
  const paid = await online("paid", {
    order,
    payment: "rehearsal-payment",
    currency: "USD",
    cents: 3000,
  });
  assert.equal(paid.state, "confirmed");
  await a.query("reset role");
  beforeAudit = await audit(a);
  assert.equal(Number(beforeAudit.confirmed), 1);
  assert.equal(Number(beforeAudit.gross_cents), 3000);
  assert.equal(Number(beforeAudit.discrepancies), 0);
  assert.equal(Number(beforeAudit.active_holds), 0);
  await a.query("set role authenticated");
  before = await snapshot(a);
  console.log(
    "Concurrent online hold blocked a desk booking and recorded one fictional Square advance.",
  );
});
cpSync(data, restored, { recursive: true });
await cluster(restored, async (a) => {
  assert.deepEqual(await audit(a), beforeAudit);
  await signIn(a);
  const after = await snapshot(a);
  for (const key of ["spaces", "rentals", "payments", "customers"]) {
    assert.ok(before[key]?.length, key);
    const ordered = (rows) => rows.slice().sort((a, b) => a.id - b.id);
    assert.deepEqual(ordered(after[key]), ordered(before[key]));
  }
  console.log(
    "Cold copy restored with matching spaces, rentals, payments, customers and booking audit.",
  );
});
