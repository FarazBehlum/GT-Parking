import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { bootstrapBookings } from "./booking-fixture.mjs";
import {
  reconciler,
  rehearsalSchema,
} from "../tools/payment-reconciliation.mjs";

// Never accept a database URL. Create a new local cluster with a one-time password.
const tools = join(homedir(), "AppData", "Local", "GT Parking", "pg-rehearsal");
const { Client } = createRequire(join(tools, "package.json"))("pg");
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
const clients = [];
try {
  writeFileSync(join(dir, "pw"), password);
  run(
    "initdb",
    "-D",
    data,
    "-U",
    "postgres",
    "-A",
    "scram-sha-256",
    "--pwfile=" + join(dir, "pw"),
    "--locale=C",
    "-E",
    "UTF8",
    "--no-sync",
  );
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
  for (let i = 0; i < 3; i++) {
    const c = new Client({
      host: "127.0.0.1",
      port,
      password,
      user: "postgres",
      database: "postgres",
      ssl: false,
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
  await bootstrapBookings({ exec: (sql) => observer.query(sql) });
  await observer.query(rehearsalSchema);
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
  assert.equal(await count("gt_internal.square_events"), 10);
  assert.equal(
    await count("gt_internal.square_events where outcome='processing'"),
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
} finally {
  await Promise.allSettled(clients.map((c) => c.end()));
  if (started) run("pg_ctl", "-D", data, "-m", "fast", "-w", "stop");
  rmSync(dir, { recursive: true, maxRetries: 3 });
}
