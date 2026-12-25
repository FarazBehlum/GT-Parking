// Blocking a space that is open now but reserved later. Fictional data only.
import { PGlite } from "@electric-sql/pglite";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

const migration = "20261224060000_block_open_space.sql";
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
// Running it again changes nothing.
const body = async () =>
  (
    await db.query(
      "select md5(pg_get_functiondef('gt_internal.parking_before_discounts(text,jsonb)'::regprocedure)) v",
    )
  ).rows[0].v;
const once = await body();
await db.exec(readFileSync("supabase/migrations/" + migration, "utf8"));
assert.equal(await body(), once);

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
const space = async (id) =>
  (await call("read")).spaces.find((s) => s.id === id).blocked;
let plate = 0;
const book = async (op, id, from, to) =>
  (
    await call(op, {
      name: "Block example",
      plate: "BLOCK-" + ++plate,
      space: id,
      arrivalDate: await date(from),
      departureDate: await date(to),
      terms: "advance",
      ratePlan: "standard",
      price: 30 * (to - from),
    })
  ).rental;
const inUse = /in use or due today/;

// Reserved from tomorrow or later: staff can block it, and nobody can book it.
for (const start of [1, 4]) {
  const id = free.shift();
  const stay = await book("reserve", id, start, start + 2);
  await call("block", { space: id, reason: "Front desk" });
  assert.equal(await space(id), "Front desk");
  await assert.rejects(book("reserve", id, 20, 21), /Space unavailable/);
  await assert.rejects(book("walk", id, 0, 1), /Space unavailable/);
  const kept = (await call("read")).rentals.find((r) => r.id === stay);
  assert.deepEqual([kept.state, kept.space], ["reserved", id]);
  // On the arrival day, check-in waits until staff reopen the space.
  await db.query(
    "update rentals set arrival=((now() at time zone 'America/New_York')::date)::timestamp at time zone 'America/New_York' where id=$1",
    [stay],
  );
  await assert.rejects(call("checkin", { rental: stay }), /Space unavailable/);
  await call("unblock", { space: id });
  assert.equal(await space(id), null);
  await call("checkin", { rental: stay });
  await book("reserve", id, 20, 21);
}

// A stay due today, a parked truck and an existing block still refuse.
const due = free.shift();
await book("reserve", due, 0, 1);
await assert.rejects(call("block", { space: due, reason: "x" }), inUse);
const parked = free.shift();
await book("walk", parked, 0, 1);
await assert.rejects(call("block", { space: parked, reason: "x" }), inUse);
const empty = free.shift();
await call("block", { space: empty, reason: "Front desk" });
await assert.rejects(
  call("block", { space: empty, reason: "again" }),
  /Space unavailable/,
);

// Online customers skip a blocked space. A checkout in progress stops a block.
const online = async (op, p) =>
  (
    await db.query("select gt_internal.online_booking($1,$2) v", [
      op,
      JSON.stringify(p),
    ])
  ).rows[0].v;
const only = free.shift();
await db.query(
  "update spaces set blocked='Test' where blocked is null and id<>$1",
  [only],
);
const stay = {
  plan: "daily",
  arrival: await date(1),
  departure: await date(2),
  rates: { daily: 3000, monthly: 75000 },
};
assert.equal((await online("availability", stay)).state, "available");
await call("block", { space: only, reason: "Front desk" });
assert.equal((await online("availability", stay)).state, "full");
await call("unblock", { space: only });
const token = "11111111-1111-4111-8111-111111111111";
const actor = "22222222-2222-4222-8222-222222222222";
await db.exec(`insert into auth.users(id) values ('${actor}');
insert into employees(id,name,role) values ('${actor}','Online reservations','disabled');`);
await online("hold", {
  ...stay,
  token,
  actor,
  cents: 3000,
  network: "0".repeat(64),
  guest: {
    name: "Test Driver",
    phone: "9545550121",
    vehicle: "Bobtail",
    plate: "BLOCK9",
  },
});
await assert.rejects(
  call("block", { space: only, reason: "x" }),
  /paying for this space online/,
);
await db.exec(
  "update gt_internal.online_bookings set expires=now()-interval '1 minute'",
);
await call("block", { space: only, reason: "Front desk" });
assert.equal(await space(only), "Front desk");
console.log(
  "Blocking open spaces, later reservations, online booking and refusals passed",
);
