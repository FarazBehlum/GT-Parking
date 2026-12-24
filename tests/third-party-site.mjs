import { PGlite } from "@electric-sql/pglite";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

const migration = "20261224200000_third_party_site.sql";
const site = "Third-party site";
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
// The migration is safe to run twice.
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
  name: "Site example",
  plate: "SITE-1",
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

// A site payment posts at face value beside another method, with no fee.
await collect(
  { method: "Cash", amount: 10 },
  { method: site, amount: 50, note: "Booking 123" },
);
const paid = (await receipts()).find((p) => p.method === site);
assert.equal(paid.amount, 50);
assert.equal(paid.note, "Booking 123");
assert.equal((await stay()).charges?.length || 0, 0);
await assert.rejects(collect({ method: site, amount: 31 }));
await assert.rejects(collect({ method: "Third party", amount: 1 }), /check/);
assert.equal((await receipts()).length, 2);

// Daily close leaves site payments out of the count and its receipt marker.
const count = async (day) =>
  (
    await db.query(
      `select coalesce(max(id),0) as "lastReceipt",
        coalesce(sum(amount) filter(where method='Cash'),0)::float as "Cash",
        coalesce(sum(amount) filter(where method='Zelle'),0)::float as "Zelle",
        coalesce(sum(amount) filter(where method='Wire transfer'),0)::float as "Wire transfer",
        coalesce(sum(amount) filter(where method='Square'),0)::float as "Square"
      from payments where method<>$2
        and (created at time zone 'America/New_York')::date=$1`,
      [day, site],
    )
  ).rows[0];
const entry = { day: today, ...(await count(today)) };
assert(entry.lastReceipt < paid.id);
// A page opened before the update still includes the site receipt.
await assert.rejects(
  call("closeDay", { ...entry, lastReceipt: paid.id }),
  /Refresh/,
);
await assert.rejects(
  call("closeDay", { ...entry, Cash: entry.Cash + 50 }),
  /Explain the difference/,
);
await call("closeDay", entry);
const closes = async (day) =>
  (await call("read")).closes.filter((c) => c.business_day === day);
const [close] = await closes(today);
assert.equal(close.expected.Cash, entry.Cash);
assert(!(site in close.expected) && !(site in close.counted));

// Refunds keep the method, and later site entries never reopen the day.
await call("refund", { original: paid.id, amount: 5, reason: "Overpaid" });
await collect({ method: site, amount: 20 });
assert.equal(
  (await receipts())
    .filter((p) => p.method === site)
    .reduce((n, p) => n + p.amount, 0),
  65,
);
assert.equal((await count(today)).lastReceipt, close.last_receipt);
await assert.rejects(call("closeDay", entry), /Already closed/);

// A mislabelled cash receipt can be corrected, which does need a recount.
const cash = (await receipts()).find((p) => p.method === "Cash");
await call("correction", {
  original: cash.id,
  amount: 10,
  reason: "Paid through the site",
});
await collect({ method: site, amount: 10 });
const recount = await count(today);
assert.equal(recount.Cash, entry.Cash - 10);
await call("closeDay", { day: today, ...recount });
assert.equal((await closes(today)).length, 2);

// Backdated check-in accepts an earlier site payment.
const prior = await call("priorWalk", {
  name: "Prior site",
  plate: "SITE-2",
  space: free.shift(),
  actualArrival: new Date(Date.now() - 49 * 3600000).toISOString(),
  ratePlan: "standard",
  terms: "departure",
  price: 90,
  confirmPrior: "yes",
  reason: "Already parked at launch",
  priorPayments: JSON.stringify([
    { day: yesterday, method: site, amount: "40", month: 1 },
  ]),
});
assert.equal((await receipts(prior.rental))[0].method, site);
console.log(
  "Third-party site payments, refunds, backdating and daily close passed",
);
await db.close();
