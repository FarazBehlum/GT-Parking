import { PGlite } from "@electric-sql/pglite";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

const migration = "20261229160000_customer_merge.sql";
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
for (const op of [
  "previewMerge",
  "mergeCustomers",
  "addToCompany",
  "previewTransfer",
  "transferStays",
])
  await assert.rejects(call(op, { keep: 1, source: 2 }), /Only admins/);
await login(1);
const read = () => call("read");
const initial = await read();
const r = initial.rentals.find(
  (r) => r.vehicle && initial.payments.some((p) => p.rental === r.id),
);
const source = r.customer;
await db.exec(
  "reset role; update customers set company=false where id=" +
    source +
    "; insert into customers(id,name,company,phone) values (9001,'Kept',false,'555'),(9002,'Fleet',true,'123'); set role authenticated",
);
const keep = 9001;
const pair = { keep, source };
const people = (await read()).customers;
const link = {
  keep: 9002,
  source,
  personRevision: people.find((c) => c.id === source).revision,
  companyRevision: people.find((c) => c.id === 9002).revision,
};
await assert.rejects(call("previewMerge", link), /same type/);
await assert.rejects(call("previewMerge", { keep, source: keep }), /different/);
const old = await call("previewMerge", pair);
await call("addToCompany", link);
await assert.rejects(call("addToCompany", link), /Already linked/);
assert.equal(
  (await read()).rentals.find((x) => x.id === r.id).customer,
  source,
);
const merge = {
  ...pair,
  confirm: String(source),
  reason: "Duplicate account",
  version: old.version,
};
await assert.rejects(call("mergeCustomers", merge), /Preview again/);
await db.exec(
  "reset role; insert into document_links(token_hash,rental,kind,created_by,expires) values ('abc'," +
    r.id +
    ",'Invoice',auth.uid(),now()+interval '1 day'); set role authenticated",
);
const preview = await call("previewMerge", pair);
assert.equal(preview.links, 1);
merge.version = preview.version;
await assert.rejects(
  call("mergeCustomers", { ...merge, confirm: "" }),
  /Confirm/,
);
await call("mergeCustomers", merge);
const data = await read();
assert.ok(!data.customers.some((c) => c.id === source));
assert.equal(data.rentals.find((x) => x.id === r.id).customer, keep);
assert.equal(data.vehicles.find((v) => v.id === r.vehicle).customer, keep);
assert.ok(
  data.contacts.some(
    (c) => c.person_id === keep && c.customer === 9002 && !c.authorized,
  ),
);
assert.deepEqual(data.payments, initial.payments);
const history = (await db.query("select customer_history($1) as h", [keep]))
  .rows[0].h;
assert.ok(history.some((e) => e.action === "mergeCustomers"));
assert.ok(history.some((e) => e.action === "addToCompany"));
await assert.rejects(call("mergeCustomers", merge), /no longer available/);
await db.exec("reset role");
assert.equal(
  (
    await db.query(
      "select count(*)::int n from document_links where revoked is not null",
    )
  ).rows[0].n,
  1,
);

await db.exec(
  "insert into customers(id,name,company) values(9003,'Another fleet',true),(9004,'Driver',false); set role authenticated",
);
const updated = (await read()).customers;
await call("addToCompany", {
  keep: 9003,
  source: 9004,
  personRevision: updated.find((c) => c.id === 9004).revision,
  companyRevision: updated.find((c) => c.id === 9003).revision,
  confirmed: "on",
});
const companies = { keep: 9002, source: 9003 };
const companyPreview = await call("previewMerge", companies);
assert.equal(companyPreview.authorized, 1);
await call("mergeCustomers", {
  ...companies,
  version: companyPreview.version,
  confirm: "9003",
  reason: "Same company",
});
const merged = await read();
assert.ok(
  merged.contacts.some(
    (c) => c.person_id === 9004 && c.customer === 9002 && c.authorized,
  ),
);
assert.ok(merged.customers.some((c) => c.id === 9004 && !c.company));
await assert.rejects(
  call("editProfile", {
    customer: 9004,
    revision: updated.find((c) => c.id === 9004).revision,
    company: "on",
    name: "Driver",
  }),
  /Linked profiles/,
);

await db.exec(
  "reset role;update employees set role='manager' where id=auth.uid();update rentals set customer=9001,vehicle=null where id=(select min(id) from rentals where state='reserved' and customer<>9001);set role authenticated",
);
const before = await read();
const personal = before.rentals.find(
  (x) => x.customer === 9001 && x.id !== r.id,
);
assert.ok(personal);
const transfer = {
  source: 9001,
  keep: 9002,
  companyRevision: before.customers.find((c) => c.id === 9002).revision,
  personRevision: before.customers.find((c) => c.id === 9001).revision,
  stays: String(r.id),
};
await assert.rejects(
  call("previewTransfer", { ...transfer, stays: "999999" }),
  /personal stays/,
);
if (r.state === "active")
  await assert.rejects(
    call("previewTransfer", transfer),
    /driver authorization/,
  );
transfer.confirmed = "on";
const plan = await call("previewTransfer", transfer);
assert.ok(plan.count > 0);
await assert.rejects(
  call("transferStays", {
    ...transfer,
    confirm: "9002",
    reason: "Billing requested",
    version: "bad",
  }),
  /Preview again/,
);
await call("transferStays", {
  ...transfer,
  confirm: "9002",
  reason: "Billing requested",
  version: plan.version,
});
const after = await read();
assert.deepEqual(after.payments, before.payments);
assert.deepEqual(
  after.rentals.find((x) => x.id === personal.id),
  personal,
);
const moved = after.rentals.find((x) => x.id === r.id);
assert.equal(moved.customer, 9002);
assert.equal(moved.booking_name, "Kept");
assert.ok(
  after.vehicles.some((x) => x.id === moved.vehicle && x.customer === 9002),
);
assert.ok(
  after.contacts.some(
    (x) => x.person_id === 9001 && x.customer === 9002 && x.authorized,
  ),
);
await assert.rejects(call("previewTransfer", transfer), /personal stays/);
await db.close();
console.log("Merge, stale preview, access, links, ledger and history passed");
