import { PGlite } from "@electric-sql/pglite";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

const migration = "20261229180000_combined_payment.sql";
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
await login(2);
await assert.rejects(call("combinedList", { payer: 1 }), /Only admins/);
await login(1);
const read = () => call("read");
const before = await read();
const stays = before.rentals
  .filter(
    (r) =>
      r.price === 120 &&
      !before.payments.some((p) => p.rental === r.id) &&
      r.state !== "cancelled",
  )
  .slice(0, 5);
assert.equal(stays.length, 5);
const payer = stays[0].customer,
  number = "INV-C123456789ABC";
const lines = stays.map((r) => ({
  rental: r.id,
  month: 1,
  customer: r.customer,
  gross: 12000,
  due: 12000,
}));
const args = { payer, number };
await assert.rejects(
  call("combinedInvoice", {
    ...args,
    lines: JSON.stringify([...lines, lines[0]]),
  }),
  /Duplicate/,
);
await call("combinedInvoice", { ...args, lines: JSON.stringify(lines) });
assert.equal((await call("combinedList", { payer }))[0].number, number);
const data = {
  ...args,
  method: "Cash",
  amount: "100.03",
  note: "One payment",
  requestId: "00000000-0000-4000-8000-000000000001",
};
const quote = await call("combinedQuote", data);
assert.deepEqual(
  quote.lines.map((l) => l.allocated),
  [2001, 2001, 2001, 2000, 2000],
);
await assert.rejects(
  call("combinedPayment", { ...data, version: "wrong" }),
  /Balances changed/,
);
// Reject the last allocation in this disposable database to exercise rollback.
await db.exec(
  "reset role; alter table payments add constraint reject_last check (rental<>" +
    quote.lines.at(-1).rental +
    ") not valid; set role authenticated",
);
await assert.rejects(
  call("combinedPayment", { ...data, version: quote.version }),
  /reject_last/,
);
assert.deepEqual((await read()).payments, before.payments);
assert.equal((await call("combinedBalance", args)).history.length, 0);
await db.exec(
  "reset role; alter table payments drop constraint reject_last; set role authenticated",
);
const saved = await call("combinedPayment", {
  ...data,
  version: quote.version,
});
assert.equal(saved.receipts.length, 5);
assert.ok(saved.receipts.every(Boolean));
assert.deepEqual(
  await call("combinedPayment", { ...data, version: quote.version }),
  saved,
);
await assert.rejects(
  call("combinedPayment", {
    ...data,
    version: quote.version,
    requestId: "00000000-0000-4000-8000-000000000003",
  }),
  /Balances changed/,
);
const next = await read();
assert.equal(next.payments.length - before.payments.length, 5);
assert.equal((await call("combinedBalance", args)).due, 49997);
await assert.rejects(
  call("combinedQuote", { ...data, amount: "500" }),
  /remaining/,
);
await db.exec(
  "reset role; update employees set role='manager' where id=auth.uid(); set role authenticated",
);
const final = {
  ...data,
  amount: "499.97",
  requestId: "00000000-0000-4000-8000-000000000002",
};
const q = await call("combinedQuote", final);
await call("combinedPayment", { ...final, version: q.version });
assert.equal((await call("combinedBalance", args)).due, 0);
const all = await read();
for (const r of stays)
  assert.equal(
    all.payments
      .filter((p) => p.rental === r.id)
      .reduce((n, p) => n + Math.round(p.amount * 100), 0),
    12000,
  );
await db.close();
console.log(
  "Five-truck payment, partial cents, full settlement, duplicate protection and roles passed",
);
