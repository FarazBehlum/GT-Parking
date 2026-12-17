import { PGlite } from "@electric-sql/pglite";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
const db = new PGlite();
await db.exec(readFileSync("demo/bootstrap.sql", "utf8"));
await db.exec(`
create table auth.sessions(id uuid primary key, user_id uuid,created_at timestamptz default now(),aal text,not_after timestamptz);
create function auth.jwt() returns jsonb language sql as $$ select current_setting('demo.jwt')::jsonb $$;
insert into auth.sessions(id,user_id,aal) select id,id,'aal1' from auth.users;
`);
for (const file of readdirSync("supabase/migrations")
  .filter((f) => f.endsWith(".sql"))
  .sort()) {
  await db.exec(readFileSync("supabase/migrations/" + file, "utf8"));
  if (file.endsWith("_date_only_stays.sql"))
    await db.exec(readFileSync("demo/seed.sql", "utf8"));
}
const query = async (sql) =>
  (await db.query("select " + sql + " as value")).rows[0].value;
const actor = async (n, aal) => {
  const id = "00000000-0000-0000-0000-00000000000" + n;
  await db.exec(
    `reset role;set demo.actor='${id}';set demo.jwt='{"session_id":"${id}","aal":"${aal}"}';set role authenticated`,
  );
};
await db.exec("set role anon");
await assert.rejects(query("employee_session('status')"), /permission denied/);
await assert.rejects(query("customer_history(1)"), /permission denied/);
await actor(1, "aal1");
await assert.rejects(query("customer_history(1)"), /verification required/);
assert.equal((await query("employee_session('status')")).mfa, true);
for (const fn of [
  "parking",
  "lot_reports",
  "team_activity",
  "lot_performance",
  "inspect_lot",
]) {
  await assert.rejects(query(fn + "('read')"), /verification required/);
  await assert.rejects(
    query("gt_internal." + fn + "('read')"),
    /permission denied/,
  );
}
await actor(1, "aal2");
await assert.rejects(
  query("employee_session('start')"),
  /verification required/,
);
await db.exec(
  "reset role;update auth.sessions set aal='aal2' where user_id=auth.uid();set role authenticated",
);
await query("employee_session('start')");
assert.ok((await query("parking('read')")).timeline);
await assert.rejects(
  query(`parking('read','{"photo":"data:image/jpeg;base64,QUJD"}')`),
  /Invalid JPEG/,
);
await query("employee_session('lock')");
await assert.rejects(query("employee_session('start')"), /expired/);
await actor(2, "aal1");
await db.exec(
  "reset role; update public.employees set role='manager' where id=auth.uid(); set role authenticated",
);
assert.equal((await query("employee_session('status')")).mfa, false);
await query("employee_session('start')");
assert.ok((await query("parking('read')")).timeline);
// A role change must take effect before another read on the same session.
await db.exec(
  "reset role; update public.employees set role='admin' where id=auth.uid(); set role authenticated",
);
await assert.rejects(query("parking('read')"), /verification required/);
await db.exec(
  "reset role; update public.employees set role='staff' where id=auth.uid(); set role authenticated",
);
assert.equal((await query("employee_session('status')")).mfa, false);
await query("employee_session('start')");
await query("employee_session('touch')");
const person = (await query("parking('read')")).customers[0];
const correction = {
  ...person,
  customer: person.id,
  name: "Corrected Example",
  company: person.company ? "on" : "off",
  billingAddress: "Unit 32",
};
const edit = () =>
  db.query("select parking('editProfile',$1)", [JSON.stringify(correction)]);
await edit();
await assert.rejects(edit(), /Customer changed/);
const audit = await query("customer_history(" + person.id + ")");
assert.equal(audit.length, 1);
assert.equal(audit[0].before.name, person.name);
assert.equal(audit[0].after.name, correction.name);
assert.equal(audit[0].actor, "Sam Demo");
assert.ok(audit[0].at);
// The local service owns its embedded database and sets demo.actor after sign-in.
await db.exec("reset role");
const desktop = await db.query(
  readFileSync("tools/customer-history.sql", "utf8"),
  [person.id],
);
assert.deepEqual(desktop.rows[0].data, audit);
await db.exec("set role authenticated");
await query("parking('read')");
await db.exec(
  "reset role;update gt_internal.employee_sessions set touched=now()-interval '16 min';set role authenticated",
);
for (const q of [
  "customer_history(1)",
  "employee_session('touch')",
  "employee_session('start')",
  "parking('read')",
])
  await assert.rejects(query(q), /expired/);
await db.exec(
  "reset role;update auth.sessions set created_at=now()-interval '13 hours';set role authenticated",
);
await assert.rejects(query("employee_session('status')"), /expired/);
await db.close();
console.log("Hosted session, MFA, attachment and permissions checks passed");
