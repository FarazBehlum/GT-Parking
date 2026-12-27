import { PGlite } from "@electric-sql/pglite";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

const migration = "20261227010000_cancel_closed.sql";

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
const act = async (op, reason) =>
  call(op, { rental, revision: (await stay()).revision, reason });
await act("checkin");
await act("checkout");
await db.query(
  "update rentals set arrival=arrival-interval '5 days', departure=departure-interval '5 days', checked_in=checked_in-interval '5 days', checked_out=checked_out-interval '5 days' where id=$1",
  [rental],
);
const closed = await stay();
assert.equal(closed.state, "closed");
await db.exec("update employees set role='staff' where id=auth.uid()");
await assert.rejects(act("cancel", "Training"), /managers/);
await db.exec("update employees set role='manager' where id=auth.uid()");
await assert.rejects(act("cancel"), /reason/i);
await act("cancel", "Training");
assert.equal((await stay()).state, "cancelled");
assert.equal((await stay()).checked_out, closed.checked_out);
assert.ok((await stay()).cancelled_at);
await db.close();
console.log("Passed");
