import { PGlite } from "@electric-sql/pglite";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

const migration = "20261223200000_custom_daily_rate.sql";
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
const [today, three, five] = [await date(0), await date(3), await date(5)];
const get = async (id) => (await call("read")).rentals.find((r) => r.id === id);
const terms = async (id) => {
  const r = await get(id);
  return [r.rate_plan, Number(r.daily_rate), r.billed_days, Number(r.price)];
};
let plate = 0;
const booking = (extra) => ({
  name: "Custom rate example",
  plate: "RATE-" + ++plate,
  space: free[0],
  arrivalDate: today,
  departureDate: three,
  terms: "advance",
  ratePlan: "standard",
  ...extra,
});
// Failed bookings leave the space free for the next attempt.
const book = async (op, extra) => {
  const { rental } = await call(op, booking(extra));
  free.shift();
  return rental;
};

// Reservation: the total follows the custom rate and so do later date changes.
const reserved = await book("reserve", { dailyRate: "45", price: 135 });
assert.deepEqual(await terms(reserved), ["standard", 45, 3, 135]);
let r = await get(reserved);
await call("reschedule", {
  rental: reserved,
  revision: r.revision,
  previousArrival: r.arrival,
  previousDeparture: r.departure,
  previousSpace: r.space,
  previousState: r.state,
  arrivalDate: today,
  departureDate: five,
});
assert.deepEqual(await terms(reserved), ["standard", 45, 5, 225]);

// Cents survive, and requests without a custom rate still cost $30 a day.
const walk = await book("walk", {
  arrivalDate: undefined,
  dailyRate: "45.55",
  price: 136.65,
});
assert.deepEqual(await terms(walk), ["standard", 45.55, 3, 136.65]);
const standard = await book("reserve", { price: 90 });
assert.deepEqual(await terms(standard), ["standard", 30, 3, 90]);

// A late checkout charges extra days at the stay's own rate.
await db.exec(
  `update rentals set checked_in=now()-interval '4 days 1 hour',rate_start=now()-interval '4 days 1 hour' where id=${walk}`,
);
r = await get(walk);
assert.equal(r.extra_days, 2);
await call("checkout", {
  rental: walk,
  revision: r.revision,
  confirmExtraDays: "2",
});
assert.deepEqual(await terms(walk), ["standard", 45.55, 5, 227.75]);

// Refused: a wrong total, bad amounts, and a daily rate on another plan.
for (const [p, message] of [
  [{ dailyRate: "45", price: 90 }, /Review the total/],
  [{ price: 135 }, /Review the total/],
  [{ dailyRate: "0", price: 0 }, /daily rate/],
  [{ dailyRate: "-5", price: -15 }, /daily rate/],
  [{ dailyRate: "", price: 90 }, /daily rate|numeric/],
  [{ dailyRate: null, price: 90 }, /daily rate/],
  [{ dailyRate: "NaN", price: 90 }, /daily rate/],
  [{ dailyRate: "Infinity", price: 90 }, /daily rate/],
  [{ dailyRate: "45.555", price: 136.67 }, /daily rate/],
  [{ dailyRate: "45", ratePlan: "monthly", price: 700 }, /daily rate/],
])
  await assert.rejects(call("reserve", booking(p)), message, JSON.stringify(p));

// Pricing an open walk-in later.
const pending = await book("walk", {
  arrivalDate: undefined,
  departureDate: undefined,
  ratePlan: undefined,
});
await call("price", {
  rental: pending,
  ratePlan: "standard",
  dailyRate: "60",
  price: 60,
});
assert.deepEqual(await terms(pending), ["standard", 60, 1, 60]);

// Changing an existing stay needs a reason and keeps its history.
const edit = async (extra) => {
  const s = await get(standard);
  return call("details", {
    rental: standard,
    revision: s.revision,
    customer: s.customer,
    vehicle: s.vehicle,
    terms: s.terms,
    ratePlan: "standard",
    dailyRate: "50",
    price: 150,
    ...extra,
  });
};
await assert.rejects(edit(), /reason/);
await assert.rejects(edit({ reason: "Demand", price: 90 }), /new price/);
await assert.rejects(
  edit({ reason: "Demand", ratePlan: "keep" }),
  /daily rate/,
);
await edit({ reason: "Demand" });
assert.deepEqual(await terms(standard), ["standard", 50, 3, 150]);

// Every space in a group gets the same custom rate.
const { customer } = await call("customer", {
  name: "Custom Rate Freight",
  company: "on",
});
const group = {
  customer,
  bookingName: "Fictional dispatcher",
  arrivalDate: today,
  departureDate: three,
  ratePlan: "standard",
  terms: "advance",
  units: JSON.stringify(
    free.splice(0, 2).map((space) => ({ space, vehicle: null })),
  ),
};
await assert.rejects(
  call("groupReserve", { ...group, dailyRate: 40, price: 90 }),
  /Review the total/,
);
const { rentals } = await call("groupReserve", {
  ...group,
  dailyRate: 40,
  price: 120,
});
assert.equal(rentals.length, 2);
for (const id of rentals)
  assert.deepEqual(await terms(id), ["standard", 40, 3, 120]);

// Backdated check-in.
const prior = {
  arrivalDate: undefined,
  departureDate: undefined,
  actualArrival: new Date(Date.now() - 36 * 3600_000).toISOString(),
  dailyRate: "42.50",
  reason: "Already parked",
  confirmPrior: "yes",
  priorPayments: "[]",
};
await assert.rejects(
  call("priorWalk", booking({ ...prior, price: 60 })),
  /daily rate/,
);
const past = await book("priorWalk", { ...prior, price: 85 });
assert.deepEqual(await terms(past), ["standard", 42.5, 2, 85]);
console.log("Custom daily rate checks passed");
