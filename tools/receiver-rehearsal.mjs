// Tries the payment receiver access on a disposable restore of a private backup.
// Called only by live-backup.mjs. Never connects to a hosted database.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { checkDatabase, databaseOptions } from "./payment-receiver.mjs";
import { verifier } from "./scram-verifier.mjs";

const file = (name) =>
  readFileSync(new URL("../deploy/receiver/" + name, import.meta.url), "utf8");
const print =
  "md5(pg_get_functiondef('gt_internal.online_booking(text,jsonb)'::regprocedure))";

async function login({ go, Pool, port, ca }, work) {
  const password = randomBytes(32).toString("hex");
  await go(`alter role gt_payment_receiver password '${verifier(password)}'`);
  const pool = new Pool(
    databaseOptions({ host: "127.0.0.1", port, ca, password }),
  );
  const client = await pool.connect();
  try {
    await checkDatabase(client);
    return await work(client);
  } finally {
    client.release();
    await pool.end();
  }
}

export async function rehearseReceiver(tools, b) {
  const { go, data, prints, ours } = tools;
  const at = (
    await go(
      "select host(inet_server_addr()) ip, current_setting('data_directory') directory, (select rolsuper from pg_roles where rolname=current_user) super",
    )
  ).rows[0];
  assert.equal(at.ip, "127.0.0.1");
  assert.equal(at.directory.replaceAll("\\", "/"), data.replaceAll("\\", "/"));
  assert.equal(at.super, false);
  const state = async () =>
    (
      await go(`select ${prints} as prints,
      (select jsonb_object_agg(p.oid::regprocedure::text,jsonb_build_array(md5(pg_get_functiondef(p.oid)),p.proacl::text,p.proowner)) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where ${ours} and p.prokind='f') as functions,
      (select jsonb_object_agg(c.oid::regclass::text,jsonb_build_array(c.relacl::text,c.relowner,c.relrowsecurity)) from pg_class c join pg_namespace n on n.oid=c.relnamespace where ${ours}) as tables,
      (select jsonb_object_agg(tablename||'.'||policyname,to_jsonb(p)) from pg_policies p) as policies`)
    ).rows[0];
  const before = await state();
  assert.deepEqual(before.prints, b.prints);
  const {
    rows: [{ expected }],
  } = await go(`select ${print} as expected`);
  const install = `begin; select set_config('gt.expected_booking','${expected}',true);${file("install.sql")}commit;`;
  const undo = `begin;${file("uninstall.sql")}commit;`;

  await assert.rejects(
    go(install.replace(expected, "0".repeat(32))),
    /differs from the rehearsed/,
  );
  await go("rollback");
  assert.deepEqual(await state(), before);

  // Everything that existed must be untouched. New items may only be the receiver's.
  await go(install);
  const after = await state();
  // The one permitted change: the receiver's owner role may run the booking function.
  const booking = "gt_internal.online_booking(text,jsonb)";
  const [body, access, functionOwner] = before.functions[booking];
  assert.deepEqual(after.functions[booking], [
    body,
    access.replace(/}$/, ",gt_receiver_owner=X/postgres}"),
    functionOwner,
  ]);
  after.functions[booking] = before.functions[booking];
  for (const kind of Object.keys(before))
    for (const [name, value] of Object.entries(before[kind] || {}))
      assert.deepEqual(after[kind][name], value, name + " changed");
  const added = (kind) =>
    Object.keys(after[kind]).filter((name) => !(name in (before[kind] || {})));
  assert.deepEqual(added("prints").sort(), [
    "gt_receiver.square_events",
    "gt_receiver.square_payment_orders",
  ]);
  assert.deepEqual(added("policies").sort(), [
    "online_bookings.receiver_match",
    "online_extra_payments.receiver_extra",
  ]);
  assert.equal(added("functions").length, 1);
  await go(undo);
  assert.deepEqual(await state(), before);
  await go(install);
  assert.deepEqual((await state()).prints, after.prints);
  // A stray grant to every login must cancel the install.
  await go(undo);
  await go(
    "create view public.stray as select 1 as x; grant select on public.stray to public",
  );
  await assert.rejects(go(install), /can reach tables/);
  await go("rollback");
  await go("drop view public.stray");
  assert.deepEqual(await state(), before);
  await go(install);
  await login(tools, (client) =>
    assert.rejects(client.query("select * from public.customers"), {
      code: "42501",
    }),
  );
  console.log(
    "Receiver access installed, undone and reinstalled. Existing rows, functions, tables and rules matched. Booking function " +
      expected,
  );
  // The exact text that passed, for the approved change and its undo.
  return { "receiver-install.sql": install, "receiver-undo.sql": undo };
}

export async function checkRestoredReceiver(tools, b) {
  const { go } = tools;
  assert.equal(b.receiverOwner, "gt_receiver_owner");
  const {
    rows: [owner],
  } = await go(
    "select pg_get_userbyid(proowner) as name, prosecdef from pg_proc where oid=to_regproc('gt_receiver.record_payment')",
  );
  assert.deepEqual(owner, { name: "gt_receiver_owner", prosecdef: true });
  // One fictional far-future booking and payment, on the disposable copy only.
  const {
    rows: [{ id: actor }],
  } = await go(
    "select id from public.employees where name='Online reservations' and role='disabled'",
  );
  await go(
    `insert into gt_internal.online_bookings(token,space,first_day,last_day,plan,cents,guest,actor,order_id,link_id)
     select gen_random_uuid(),(select min(id) from public.spaces where blocked is null),'2095-01-01','2095-01-15','daily',42000,
       '{"name":"Test Driver","phone":"9545550121","vehicle":"Bobtail","plate":"TEST1"}',$1,'rehearsal-order','rehearsal-link'`,
    [actor],
  );
  const outcomes = await login(tools, async (client) => {
    const pay = async (event, refund = null) =>
      (
        await client.query(
          "select gt_receiver.record_payment($1,'rehearsal-payment','payment.updated','COMPLETED','rehearsal-order',true,42000,'USD',now(),$2) as v",
          [event, refund],
        )
      ).rows[0].v;
    return [
      await pay("rehearsal-1"),
      await pay("rehearsal-1"),
      await pay("rehearsal-2", 100),
    ];
  });
  assert.deepEqual(outcomes, ["confirmed", "duplicate", "refund_review"]);
  await assert.rejects(
    go(`begin;${file("uninstall.sql")}commit;`),
    /Payment history exists/,
  );
  await go("rollback");
  console.log(
    "A backup with receiver access restored its limited rights and recorded one fictional payment.",
  );
}
