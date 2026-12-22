import { PGlite } from "@electric-sql/pglite";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

const db = new PGlite();
await db.exec(readFileSync("demo/bootstrap.sql", "utf8"));
await db.exec(`
create table auth.sessions(id uuid primary key, user_id uuid,created_at timestamptz default now(),aal text,not_after timestamptz);
create function auth.jwt() returns jsonb language sql as $$ select current_setting('demo.jwt')::jsonb $$;
`);
for (const file of readdirSync("supabase/migrations")
  .filter((f) => f.endsWith(".sql"))
  .sort()) {
  await db.exec(readFileSync("supabase/migrations/" + file, "utf8"));
  if (file.endsWith("_date_only_stays.sql"))
    await db.exec(readFileSync("demo/seed.sql", "utf8"));
}
// The demo replays the migration on an existing database.
await db.exec(
  readFileSync("supabase/migrations/20261222230000_undo_checkin.sql", "utf8"),
);
const as = async (role) => {
  const n = role === "admin" ? 1 : 2;
  await db.exec(
    `set demo.actor='00000000-0000-0000-0000-00000000000${n}'; update employees set role='${role}' where id=auth.uid()`,
  );
};
const call = async (op, p = {}) =>
  (
    await db.query("select gt_internal.parking($1,$2) v", [
      op,
      JSON.stringify(p),
    ])
  ).rows[0].v;
const stay = async (id) =>
  (await call("read")).rentals.find((r) => r.id === id);
const date = async (days) =>
  (
    await db.query(
      `select ((now() at time zone 'America/New_York')::date+${days})::text v`,
    )
  ).rows[0].v;
const today = await date(0),
  tomorrow = await date(1),
  later = await date(3);
const free = (await call("read")).spaces
  .filter((s) => !s.blocked)
  .map((s) => s.id);
for (const r of (await call("read")).rentals)
  if (["active", "reserved"].includes(r.state) && free.includes(r.space))
    free.splice(free.indexOf(r.space), 1);
const book = (p = {}) =>
  call("reserve", {
    name: "Undo example",
    plate: "UNDO-" + free[0],
    space: free.shift(),
    arrivalDate: today,
    departureDate: later,
    terms: "advance",
    ratePlan: "standard",
    price: 90,
    ...p,
  });
const undo = async (rental, p = {}) =>
  call("undoCheckin", {
    rental,
    revision: (await stay(rental)).revision,
    reason: "Wrong truck",
    confirmUndo: "yes",
    ...p,
  });
const age = (id) =>
  db.query(
    "update events set created=created-interval '1 day' where action in ('checkin','walk') and details->>'rental'=$1",
    [String(id)],
  );

await as("staff");
// Reservation: everything returns to how it was, payments included.
const { rental } = await book();
await call("payment", { rental, amount: 90, method: "Cash" });
const before = await stay(rental);
assert.equal(before.undo_checkin, null);
await assert.rejects(undo(rental), /cannot be undone/);
await call("checkin", { rental });
assert.equal((await stay(rental)).undo_checkin.from, "reservation");
await assert.rejects(undo(rental, { reason: " " }), /reason/);
await assert.rejects(undo(rental, { reason: "x".repeat(501) }), /reason/);
await assert.rejects(undo(rental, { confirmUndo: "no" }), /confirm/);
await assert.rejects(undo(rental, { revision: "old" }), /changed/);
await undo(rental);
assert.deepEqual(await stay(rental), before);
assert.equal(
  (await call("read")).payments.filter((p) => p.rental === rental).length,
  1,
);
const log = await call("history", { rental });
assert.equal(log[0].action, "undoCheckin");
assert.equal(log[0].reason, "Wrong truck");
assert.equal(log[0].before.state, "active");
assert.equal(log[0].after.state, "reserved");
assert.ok(log.some((e) => e.action === "checkin"));
await assert.rejects(undo(rental), /cannot be undone/);
// The driver can still arrive, and that check-in can be undone again.
await call("checkin", { rental });
await undo(rental);
await call("checkin", { rental });
assert.equal((await stay(rental)).state, "active");

// Company driver and monthly anniversary are restored too.
const nextMonth = await db.query(
  "select (($1::date+interval '1 month')::date-1)::text v",
  [tomorrow],
);
const fleet = await book({
  name: "Undo Fleet",
  bookingName: "Pat Example",
  company: "on",
  arrivalDate: tomorrow,
  departureDate: nextMonth.rows[0].v,
  ratePlan: "monthly",
  price: 750,
});
const agreement = await stay(fleet.rental);
await call("checkin", {
  rental: fleet.rental,
  driverName: "Fictional Driver",
  confirmed: "on",
});
assert.ok((await stay(fleet.rental)).driver);
await undo(fleet.rental);
assert.deepEqual(await stay(fleet.rental), agreement);

// Later edits block the undo and say why.
const moved = await book();
await call("checkin", moved);
await call("move", { rental: moved.rental, space: free.shift() });
assert.match((await stay(moved.rental)).undo_checkin.blocked, /changed after/);
await assert.rejects(undo(moved.rental), /changed after check-in/);

// Walk-in: cancelled and the space reopens once any payment is reversed.
const walkSpace = free.shift();
const walkInput = {
  name: "Undo walk-in",
  plate: "UNDO-WALK",
  space: walkSpace,
  departureDate: tomorrow,
  terms: "advance",
  ratePlan: "standard",
  price: 30,
};
const walk = await call("walk", walkInput);
const paid = await call("payment", {
  rental: walk.rental,
  amount: 30,
  method: "Cash",
});
await assert.rejects(undo(walk.rental), /refund or correct/);
await as("manager");
await call("correction", {
  original: paid.record,
  amount: 30,
  reason: "Entered by mistake",
});
await as("staff");
await undo(walk.rental);
const voided = await stay(walk.rental);
assert.equal(voided.state, "cancelled");
assert.equal(voided.checked_in, null);
await call("walk", { ...walkInput, name: "Next truck", plate: "NEXT-1" });

// Staff on the same day only; supervisors later.
const old = await book();
await call("checkin", old);
await age(old.rental);
assert.equal((await stay(old.rental)).undo_checkin, null);
await assert.rejects(undo(old.rental), /Ask a manager/);
await as("manager");
assert.equal((await stay(old.rental)).undo_checkin.from, "reservation");
await undo(old.rental);
assert.equal((await stay(old.rental)).state, "reserved");
await as("disabled");
await assert.rejects(
  call("undoCheckin", { rental: old.rental }),
  /Employee access/,
);
await db.exec("set role authenticated");
await assert.rejects(
  db.query("select gt_internal.checkin_undo(null,'admin')"),
  /permission denied/,
);
console.log(
  "Undo check-in: reservation, monthly, walk-in, payment, edit, role, stale and audit checks passed",
);
await db.close();
