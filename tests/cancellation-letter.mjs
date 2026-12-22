import { PGlite } from "@electric-sql/pglite";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

const migration = "20261222230400_cancellation_letter.sql";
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
const login = async (n) => {
  const id = "00000000-0000-0000-0000-00000000000" + n;
  await db.exec(`reset role; set demo.actor='${id}';
    set demo.jwt='{"session_id":"${id}","aal":"aal2"}';
    update employees set role='${n === 1 ? "admin" : "staff"}' where id=auth.uid();
    set role authenticated; select employee_session('start')`);
};
const call = async (op, p = {}) =>
  (await db.query("select parking($1,$2) v", [op, JSON.stringify(p)])).rows[0]
    .v;
const open = async (token) => {
  await db.exec("reset role; set role anon");
  try {
    return (await db.query("select shared_document($1) v", [token])).rows[0].v;
  } finally {
    await db.exec("reset role; set role authenticated");
  }
};
const stay = async (id) =>
  (await call("read")).rentals.find((r) => r.id === id);
const letter = (rental, p = {}) =>
  call("shareLink", { rental, kind: "Cancellation", ...p });

await login(2);
const lot = await call("read");
const taken = lot.rentals
  .filter((r) => ["active", "reserved"].includes(r.state))
  .map((r) => r.space);
const free = lot.spaces
  .filter((s) => !s.blocked && !taken.includes(s.id))
  .map((s) => s.id);
const date = async (days) =>
  (
    await db.query(
      `select ((now() at time zone 'America/New_York')::date+${days})::text v`,
    )
  ).rows[0].v;
const today = await date(0),
  later = await date(3);
const book = async (op = "reserve") =>
  (
    await call(op, {
      name: "Letter example",
      plate: "LTR-" + free[0],
      space: free.shift(),
      ...(op === "reserve" ? { arrivalDate: today } : {}),
      departureDate: later,
      terms: "advance",
      ratePlan: "standard",
      price: 90,
    })
  ).rental;

// Staff cancel a paid reservation and send the letter.
const paid = await book();
await call("payment", { rental: paid, amount: 90, method: "Wire transfer" });
const old = await call("shareLink", { rental: paid, kind: "Confirmation" });
assert.equal((await stay(paid)).cancelled_at, null);
await assert.rejects(letter(paid), /Cancel the reservation/);
const secret = "INTERNAL-REASON-ONLY";
const result = await call("cancel", { rental: paid, reason: secret });
assert.equal(result.rental, paid);
assert.ok(Date.parse((await stay(paid)).cancelled_at));
const link = await letter(paid);
const shared = await open(link.token);
assert.equal(shared.kind, "Cancellation");
assert.deepEqual(
  shared.rentals.map((r) => [r.id, r.state]),
  [[paid, "cancelled"]],
);
assert.ok(shared.rentals[0].cancelled_at);
assert.equal(shared.payments[0].amount, 90);
// Customers never receive the staff reason.
assert.ok(!JSON.stringify(shared).includes(secret));

// Other documents stay closed after a cancellation.
await assert.rejects(open(old.token), /no longer available/);
for (const kind of ["Invoice", "Receipt", "Confirmation"])
  await assert.rejects(
    call("shareLink", { rental: paid, kind }),
    /current parking stay/,
  );
await assert.rejects(letter(paid, { period: 1 }), /billing period/);
await assert.rejects(letter(paid, { wholeGroup: "true" }), /group/);

// The same link follows a later refund, which still needs a supervisor.
const original = shared.payments[0].id;
const refund = { original, amount: 90, reason: "Cancelled" };
await assert.rejects(call("refund", refund), /Admin or manager/);
await login(1);
await call("refund", refund);
await login(2);
assert.equal(
  (await open(link.token)).payments.reduce((n, p) => n + p.amount, 0),
  0,
);
const sent = await call("documentLinks", { rental: paid });
assert.equal(sent.find((l) => l.kind === "Cancellation").opens, 2);
await call("revokeLink", { rental: paid, link: link.id });
await assert.rejects(open(link.token), /turned off/);

// No-shows and undone walk-ins are not customer cancellations.
const missed = await book();
await call("noShow", {
  rental: missed,
  revision: (await stay(missed)).revision,
  reason: "Did not arrive",
});
const walk = await book("walk");
await call("undoCheckin", {
  rental: walk,
  revision: (await stay(walk)).revision,
  reason: "Wrong truck",
  confirmUndo: "yes",
});
for (const id of [missed, walk]) {
  assert.equal((await stay(id)).state, "cancelled");
  assert.equal((await stay(id)).cancelled_at, null);
  await assert.rejects(letter(id), /current parking stay/);
}
await db.exec("reset role; set role anon");
await assert.rejects(
  db.query("select gt_internal.cancelled_at(null)"),
  /permission denied/,
);
console.log("Cancellation letter links, refunds, privacy and limits passed");
await db.close();
