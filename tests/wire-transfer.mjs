import { PGlite } from "@electric-sql/pglite";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

const migration = "20261222230300_wire_transfer.sql";
const db = new PGlite();
await db.exec(readFileSync("demo/bootstrap.sql", "utf8"));
await db.exec(`
create table auth.sessions(id uuid primary key, user_id uuid,created_at timestamptz default now(),aal text,not_after timestamptz);
create function auth.jwt() returns jsonb language sql as $$ select current_setting('demo.jwt')::jsonb $$;
insert into auth.sessions(id,user_id,aal) select id,id,'aal2' from auth.users;
`);
for (const file of readdirSync("supabase/migrations")
  .filter((f) => f.endsWith(".sql"))
  .sort()) {
  await db.exec(readFileSync("supabase/migrations/" + file, "utf8"));
  if (file.endsWith("_date_only_stays.sql"))
    await db.exec(readFileSync("demo/seed.sql", "utf8"));
}
// The demo replays the migration on an existing database.
await db.exec(readFileSync("supabase/migrations/" + migration, "utf8"));
await db.exec(
  `set demo.actor='00000000-0000-0000-0000-000000000001';
  set demo.jwt='{"session_id":"00000000-0000-0000-0000-000000000001","aal":"aal2"}';
  update employees set role='admin' where id=auth.uid();
  select employee_session('start')`,
);
const call = async (op, p = {}) =>
  (await db.query("select public.parking($1,$2) v", [op, JSON.stringify(p)]))
    .rows[0].v;
const date = async (days) =>
  (
    await db.query(
      `select ((now() at time zone 'America/New_York')::date+${days})::text v`,
    )
  ).rows[0].v;
const lot = await call("read");
const taken = lot.rentals
  .filter((r) => ["active", "reserved"].includes(r.state))
  .map((r) => r.space);
const free = lot.spaces
  .filter((s) => !s.blocked && !taken.includes(s.id))
  .map((s) => s.id);
const today = await date(0),
  yesterday = await date(-1);

const { rental } = await call("reserve", {
  name: "Wire example",
  plate: "WIRE-1",
  space: free.shift(),
  arrivalDate: today,
  departureDate: await date(3),
  terms: "advance",
  ratePlan: "standard",
  price: 90,
});
const stay = async () =>
  (await call("read")).rentals.find((r) => r.id === rental);
const receipts = async (id = rental) =>
  (await call("read")).payments.filter((p) => p.rental === id);
const collect = async (...parts) =>
  call("collect", {
    rental,
    revision: (await stay()).revision,
    lastReceipt: Math.max(0, ...(await receipts()).map((p) => p.id)),
    advance: "no",
    parts: JSON.stringify(parts),
  });

// A wire posts at face value, beside another method, with no card fee.
await collect(
  { method: "Wire transfer", amount: 50, note: "Ref 123" },
  { method: "Cash", amount: 10 },
);
const wire = (await receipts()).find((p) => p.method === "Wire transfer");
assert.equal(wire.amount, 50);
assert.equal(wire.note, "Ref 123");
assert.equal((await stay()).charges?.length || 0, 0);
await assert.rejects(collect({ method: "Wire transfer", amount: 31 }));
await assert.rejects(collect({ method: "Wire", amount: 1 }), /method_check/);
assert.equal((await receipts()).length, 2);

// Reversals keep the original method.
await call("refund", { original: wire.id, amount: 5, reason: "Overpaid" });
assert.equal(
  (await receipts())
    .filter((p) => p.method === "Wire transfer")
    .reduce((n, p) => n + p.amount, 0),
  45,
);

const count = async (day) =>
  (
    await db.query(
      `select coalesce(max(id),0) as "lastReceipt",
        coalesce(sum(amount) filter(where method='Cash'),0)::float as "Cash",
        coalesce(sum(amount) filter(where method='Zelle'),0)::float as "Zelle",
        coalesce(sum(amount) filter(where method='Wire transfer'),0)::float as "Wire transfer",
        coalesce(sum(amount) filter(where method='Square'),0)::float as "Square"
      from payments where (created at time zone 'America/New_York')::date=$1`,
      [day],
    )
  ).rows[0];
const entry = { day: today, ...(await count(today)) };
assert.equal(entry["Wire transfer"], 45);
// A page opened before the update cannot hide a wire receipt.
const { "Wire transfer": _, ...old } = entry;
await assert.rejects(call("closeDay", old), /wire transfer count/);
await assert.rejects(
  call("closeDay", { ...entry, "Wire transfer": "" }),
  /numeric|amount/,
);
await assert.rejects(
  call("closeDay", { ...entry, "Wire transfer": 44 }),
  /Explain the difference/,
);
await call("closeDay", entry);
const close = (await call("read")).closes.find((c) => c.business_day === today);
assert.equal(close.expected["Wire transfer"], 45);
assert.equal(close.counted["Wire transfer"], 45);

// Backdated check-in accepts an earlier wire.
const prior = await call("priorWalk", {
  name: "Prior wire",
  plate: "WIRE-2",
  space: free.shift(),
  actualArrival: new Date(Date.now() - 49 * 3600000).toISOString(),
  ratePlan: "standard",
  terms: "departure",
  price: 90,
  confirmPrior: "yes",
  reason: "Already parked at launch",
  priorPayments: JSON.stringify([
    { day: yesterday, method: "Wire transfer", amount: "40", month: 1 },
  ]),
});
assert.equal((await receipts(prior.rental))[0].method, "Wire transfer");
// With no wires that day, an older page can still close it.
await db.query("update payments set method='Zelle' where rental=$1", [
  prior.rental,
]);
const { "Wire transfer": none, ...earlier } = await count(yesterday);
assert.equal(none, 0);
await call("closeDay", { day: yesterday, ...earlier });
assert.equal(
  (await call("read")).closes.find((c) => c.business_day === yesterday)
    .expected["Wire transfer"],
  0,
);
console.log(
  "Wire transfer payments, refunds, backdating and daily close passed",
);
await db.close();
