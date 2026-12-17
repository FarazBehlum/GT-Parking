import { PGlite } from "@electric-sql/pglite";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const db = new PGlite();
for (const f of [
  "demo/bootstrap.sql",
  "supabase/migrations/202612140001_lot.sql",
  "supabase/migrations/20261215071844_stay_pricing.sql",
  "supabase/migrations/20261215144951_date_only_stays.sql",
  "supabase/migrations/20261215151234_edit_stay_dates.sql",
  "demo/seed.sql",
  "supabase/migrations/20261215154153_reservation_details.sql",
  "supabase/migrations/20261215160133_customer_accounts.sql",
  "supabase/migrations/20261215210352_front_desk.sql",
  "supabase/migrations/20261215211908_monthly_parking.sql",
  "supabase/migrations/20261215214028_reservation_names.sql",
  "supabase/migrations/20261216021513_reservation_folio.sql",
  "supabase/migrations/20261216023706_lot_inspections.sql",
  "supabase/migrations/20261216024528_maintenance_incidents.sql",
  "supabase/migrations/20261216025518_performance_snapshot.sql",
  "supabase/migrations/20261216030429_team_permissions.sql",
  "supabase/migrations/20261216140156_private_implementations.sql",
  "supabase/migrations/20261216153000_folio_discounts.sql",
  "supabase/migrations/20261216160000_daily_overstay.sql",
  "supabase/migrations/20261216170000_lot_timeline.sql",
])
  await db.exec(readFileSync(f, "utf8"));
await db.exec(`
create table auth.sessions(id uuid primary key, user_id uuid,created_at timestamptz default now(),aal text,not_after timestamptz);
create function auth.jwt() returns jsonb language sql as $$ select current_setting('demo.jwt')::jsonb $$;
insert into auth.sessions(id,user_id,aal) select id,id,'aal1' from auth.users;
`);
await db.exec(
  readFileSync(
    "supabase/migrations/20261217141027_employee_security.sql",
    "utf8",
  ),
);
await db.exec(
  readFileSync("supabase/migrations/20261217150958_manager_mfa.sql", "utf8"),
);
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
await actor(1, "aal1");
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
await db.exec(
  "reset role; update public.employees set role='manager' where id=auth.uid(); set role authenticated",
);
assert.ok((await query("parking('read')")).timeline);
await query("employee_session('lock')");
await assert.rejects(query("employee_session('start')"), /expired/);
// Reuse the fictional administrator's session to test a manager at both assurance levels.
await db.exec(
  "reset role; update auth.sessions set aal='aal1' where user_id=auth.uid()",
);
await actor(1, "aal1");
assert.equal((await query("employee_session('status')")).mfa, true);
await assert.rejects(
  query("employee_session('start')"),
  /verification required/,
);
await assert.rejects(query("parking('read')"), /verification required/);
await actor(1, "aal2");
await assert.rejects(query("parking('read')"), /verification required/);
await db.exec(
  "reset role; update auth.sessions set aal='aal2' where user_id=auth.uid(); set role authenticated",
);
await actor(1, "aal1");
await assert.rejects(query("parking('read')"), /verification required/);
await actor(1, "aal2");
assert.equal((await query("employee_session('status')")).mfa, false);
await assert.rejects(query("employee_session('start')"), /expired/);
await actor(2, "aal1");
assert.equal((await query("employee_session('status')")).mfa, false);
await query("employee_session('start')");
await query("employee_session('touch')");
await query("parking('read')");
await db.exec(
  "reset role;update gt_internal.employee_sessions set touched=now()-interval '16 min';set role authenticated",
);
for (const q of [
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
