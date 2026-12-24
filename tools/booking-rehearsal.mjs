// Tries the booking page access on a disposable restore of a private backup.
// Called only by live-backup.mjs. Never connects to a hosted database.
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { verifier } from "./scram-verifier.mjs";

const file = (name) =>
  readFileSync(new URL("../deploy/booking/" + name, import.meta.url), "utf8");
const print =
  "md5(pg_get_functiondef('gt_internal.online_booking(text,jsonb)'::regprocedure))";

async function login({ go, Pool, port, ca }, work) {
  const password = randomBytes(32).toString("hex");
  await go(`alter role gt_booking_web password '${verifier(password)}'`);
  const pool = new Pool({
    host: "127.0.0.1",
    port,
    user: "gt_booking_web",
    database: "postgres",
    password,
    ssl: { ca },
  });
  try {
    for (const sql of [
      "select * from public.customers",
      "select * from gt_internal.online_bookings",
      "select gt_internal.online_booking('paid','{}')",
    ])
      await assert.rejects(pool.query(sql), { code: "42501" });
    return await work(
      async (op, p) =>
        (await pool.query("select gt_booking.request($1,$2) as v", [op, p]))
          .rows[0].v,
    );
  } finally {
    await pool.end();
  }
}

export async function rehearse(tools, b) {
  const { go, data, prints, ours } = tools;
  const at = (
    await go(
      "select host(inet_server_addr()) ip, current_setting('data_directory') directory, (select rolsuper from pg_roles where rolname=current_user) super",
    )
  ).rows[0];
  assert.equal(at.ip, "127.0.0.1");
  assert.equal(at.directory.replaceAll("\\", "/"), data.replaceAll("\\", "/"));
  assert.equal(at.super, false);
  assert.equal(
    b.receiverOwner,
    "gt_receiver_owner",
    "Install the receiver first",
  );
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

  await go(install);
  const after = await state();
  // Two permitted changes: one new function, and its owner may run the booking function.
  const booking = "gt_internal.online_booking(text,jsonb)";
  const [body, access, owner] = before.functions[booking];
  assert.deepEqual(after.functions[booking], [
    body,
    access.replace(/}$/, ",gt_booking_owner=X/postgres}"),
    owner,
  ]);
  const { "gt_booking.request(text,jsonb)": added, ...functions } =
    after.functions;
  assert(added);
  functions[booking] = before.functions[booking];
  assert.deepEqual({ ...after, functions }, before);
  await go(undo);
  assert.deepEqual(await state(), before);
  await go(install);
  assert.deepEqual((await state()).prints, before.prints);
  console.log(
    "Booking access installed, undone and reinstalled. Existing rows, functions, tables and rules matched. Booking function " +
      expected,
  );
  // The exact text that passed, for the approved change and its undo.
  return { "booking-install.sql": install, "booking-undo.sql": undo };
}

export async function checkRestored(tools, b) {
  const { go } = tools;
  assert.equal(b.bookingOwner, "gt_booking_owner");
  const {
    rows: [{ id: actor }],
  } = await go(
    "select id from public.employees where name='Online reservations' and role='disabled'",
  );
  const count = async () =>
    (
      await go(
        "select (select count(*) from public.rentals)||'/'||(select count(*) from public.payments) as n",
      )
    ).rows[0].n;
  const before = await count();
  // One fictional far-future hold, on the disposable copy only.
  await login(tools, async (call) => {
    const token = randomUUID();
    const stay = {
      plan: "daily",
      arrival: "2095-01-01",
      departure: "2095-01-02",
      rates: { daily: 3000, monthly: 75000 },
    };
    assert.deepEqual(await call("availability", stay), {
      state: "available",
      cents: 3000,
    });
    const hold = await call("limited_hold", {
      ...stay,
      token,
      actor,
      cents: 3000,
      network: "0".repeat(64),
      guest: {
        name: "Test Driver",
        phone: "9545550121",
        vehicle: "Bobtail",
        plate: "TEST1",
      },
    });
    assert.equal(hold.cents, 3000);
    await call("attach", { token, order: "rehearsal", link: "rehearsal" });
    assert.equal((await call("status", { token })).state, "pending");
    for (const op of ["paid", "refunded"])
      await assert.rejects(call(op, { order: "rehearsal", payment: "x" }), {
        code: "22023",
      });
    assert.deepEqual(await call("release", { token, order: "rehearsal" }), {
      released: true,
    });
  });
  assert.equal(await count(), before);
  console.log(
    "A backup with booking access restored its limited rights. A fictional hold was made and released, and recording a payment was refused.",
  );
}
