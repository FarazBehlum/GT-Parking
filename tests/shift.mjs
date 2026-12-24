// A single fictional Eastern business day. No external connections or persisted data.
import { PGlite } from "@electric-sql/pglite";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
const db = new PGlite();
await db.exec(readFileSync("demo/bootstrap.sql", "utf8"));
await db.exec(`
insert into auth.users values ('00000000-0000-0000-0000-000000000003');
create table auth.sessions(id uuid primary key, user_id uuid,created_at timestamptz default now(),aal text,not_after timestamptz);
create function auth.jwt() returns jsonb language sql as $$ select current_setting('demo.jwt')::jsonb $$;
insert into auth.sessions(id,user_id,aal) select id,id,case when id=auth.uid() then 'aal2' else 'aal1' end from auth.users;
`);
for (const f of readdirSync("supabase/migrations")
  .filter((x) => x.endsWith(".sql"))
  .sort())
  await db.exec(readFileSync("supabase/migrations/" + f, "utf8"));
await db.exec(
  `insert into employees(id,name,role) select id,'Shift '||right(id::text,1), case right(id::text,1) when '1' then 'admin' when '2' then 'staff' else 'manager' end from auth.users`,
);
const today = (
  await db.query(
    "select (now() at time zone 'America/New_York')::date::text as day",
  )
).rows[0].day;
const date = (n) =>
  new Date(Date.parse(today) + 86400000 * n).toISOString().slice(0, 10);
async function login(n) {
  const id = "00000000-0000-0000-0000-00000000000" + n;
  await db.exec(
    `reset role;set demo.actor='${id}';set demo.jwt='{"session_id":"${id}","aal":"${n === 1 ? "aal2" : "aal1"}"}';set role authenticated`,
  );
  await db.query("select employee_session('start')");
}
const post = async (op, p = {}) =>
  (await db.query("select parking($1,$2) as data", [op, JSON.stringify(p)]))
    .rows[0].data;
const read = () => post("read");
const stay = async (rental) =>
  (await read()).rentals.find((r) => r.id === rental);
const reserve = async (space, name, extra = {}) =>
  (
    await post("reserve", {
      space,
      name,
      terms: "advance",
      price: 30,
      ratePlan: "standard",
      arrivalDate: today,
      departureDate: today,
      ...extra,
    })
  ).rental;
const pay = (rental, amount, method) =>
  post("payment", { rental, amount, method });
await login(1);
const initial = await read();
assert.equal(initial.spaces.length, 130);
for (const key of ["rentals", "payments", "expenses", "closes", "customers"])
  assert.equal(initial[key].length, 0);
await post("handover", { note: "Inspect entrance and verify paid arrivals" });
await login(2);
assert.equal(
  (await read()).desk[0].note,
  "Inspect entrance and verify paid arrivals",
);
console.log("Opening and staff handover passed");
const a = await reserve(95, "Fictional Northh", {
  price: 60,
  departureDate: date(2),
});
await assert.rejects(reserve(95, "Collision"), /already assigned/);
const profileId = (await stay(a)).customer;
const customer = (await read()).customers.find((c) => c.id === profileId);
await post("editProfile", {
  customer: customer.id,
  revision: customer.revision,
  name: "Fictional North",
  phone: "555-0100",
});
const log = await post("history", { rental: a });
assert(log.some((x) => x.action === "editProfile" && x.actor === "Shift 2"));
const advance = {
  rental: a,
  revision: (await stay(a)).revision,
  lastReceipt: 0,
  advance: "yes",
  parts: JSON.stringify([
    { method: "Cash", amount: 15 },
    { method: "Zelle", amount: 15 },
  ]),
};
await post("collect", advance);
await assert.rejects(post("collect", advance), /changed/);
await post("checkin", { rental: a });
await post("move", { rental: a, space: 96 });
assert.equal((await stay(a)).space, 96);
const inspect = async (action, p = {}) =>
  (
    await db.query("select inspect_lot($1,$2) as data", [
      "inspection" + action,
      JSON.stringify(p),
    ])
  ).rows[0].data;
const sweep = await inspect("Start");
assert.equal(sweep.spaces.length, 130);
for (const row of sweep.spaces) {
  const result = await inspect("Save", {
    round: sweep.active,
    space: row.space,
    expected: JSON.stringify(row.expected),
    source: row.space % 2 ? "Lot walk" : "Camera",
    seen: "Empty",
  });
  const check = result.checks.find((c) => c.space === row.space);
  assert.equal(check.flagged, false);
  if (row.space === 96) assert.equal(check.observation, "Temporarily away");
}
await inspect("Finish", { round: sweep.active, count: 130 });
assert.equal((await stay(a)).state, "active");
console.log("130 inspection checks, temporary absence preserved assignment");
await pay(a, 30, "Square");
assert.equal((await stay(a)).price, 60);
await post("checkout", { rental: a });
assert.equal((await stay(a)).state, "closed");
console.log(
  "Duplicate rejected, corrected profile logged, split advance, move and early departure passed",
);
const missed = await reserve(95, "Fictional South");
const noShowPayment = await pay(missed, 10, "Zelle");
await post("noShow", {
  rental: missed,
  reason: "No arrival confirmed",
  revision: (await stay(missed)).revision,
});
assert.equal((await stay(missed)).no_show, true);
assert.equal(
  (await read()).payments.filter((p) => p.rental === missed)[0].amount,
  10,
);
const replacement = await reserve(95, "Fictional East");
await post("cancel", { rental: replacement, reason: "Plans changed" });
console.log(
  "No-show retained payment, released space, replacement and cancellation passed",
);
const b = (
  await post("walk", {
    space: 113,
    name: "Fictional West",
    terms: "departure",
    ratePlan: "standard",
    price: 30,
    departureDate: today,
  })
).rental;
// Simulate a 25-hour stay only on this newly created in-memory fixture.
await db.exec("reset role");
await db.query(
  "update rentals set checked_in=now()-interval '25 hours' where id=$1",
  [b],
);
await db.exec("set role authenticated");
assert.equal((await stay(b)).extra_days, 1);
await assert.rejects(post("checkout", { rental: b }), /extra days/);
await post("checkout", {
  rental: b,
  confirmExtraDays: 1,
  revision: (await stay(b)).revision,
});
assert.equal((await stay(b)).price, 60);
await post("collect", {
  rental: b,
  revision: (await stay(b)).revision,
  lastReceipt: 0,
  parts: JSON.stringify([
    { amount: 30, method: "Cash" },
    { amount: 30, method: "SquareFee" },
  ]),
  cardRate: 5,
  cardFee: "1.50",
  confirmCardFee: "yes",
});
console.log("25 hours, extra day confirmed, $30 cash and $31.50 on card");
const c = await reserve(17, "Fictional Harbor");
await post("checkin", { rental: c });
const wrong = await pay(c, 30, "Cash");
const correction = {
  original: wrong.record,
  amount: 10,
  reason: "Ten paid by Zelle instead",
};
await assert.rejects(post("correction", correction), /manager/);
await login(3);
await post("correction", correction);
await pay(c, 10, "Zelle");
await post("checkout", { rental: c });
await post("expense", {
  amount: 6,
  category: "Supplies",
  description: "Gate log book",
  day: today,
});
console.log(
  "Staff correction denied, manager corrected tender, expense entered",
);
const monthly = await reserve(5, "Fictional Monthly", {
  ratePlan: "monthly",
  price: 650,
  departureDate: (
    await db.query(
      "select ($1::date + interval '1 month' - interval '1 day')::date::text as last",
      [today],
    )
  ).rows[0].last,
});
await pay(monthly, 580, "Zelle");
await post("discount", {
  rental: monthly,
  amount: 70,
  reason: "Fictional agreed concession",
  month: 1,
  revision: (await stay(monthly)).revision,
});
const lease = await reserve(117, "Fictional Lease", {
  ratePlan: "lease",
  price: 1400,
  departureDate: date(90),
});
await assert.rejects(reserve(117, "Lease conflict"), /already assigned/);
assert.equal((await stay(lease)).lease_type, "term");
await login(2);
const snapshot = await read();
const expected = {
  Cash: 65,
  Zelle: 615,
  "Wire transfer": 0,
  Square: 61.5,
};
for (const [method, total] of Object.entries(expected))
  assert.equal(
    snapshot.payments
      .filter((p) => p.method === method)
      .reduce((a, p) => a + p.amount, 0),
    total,
  );
assert.equal(snapshot.expenses[0].amount, 6);
const close = {
  day: today,
  lastReceipt: Math.max(...snapshot.payments.map((p) => p.id)),
  ...expected,
};
await assert.rejects(post("closeDay", { ...close, Cash: 34 }), /difference/);
assert.equal((await read()).closes.length, 0);
await post("closeDay", close);
await assert.rejects(post("closeDay", close), /Already closed/);
const final = await read();
assert.equal(final.closes.length, 1);
assert.deepEqual(final.closes[0].expected, expected);

import { performanceReport } from "../.local-shift/performance.js";
import {
  ledger,
  confirmationNumber,
  confirmationLookup,
} from "../.local-shift/model.js";
async function reconcile(zelle) {
  const data = await read();
  const { balance } = ledger(data);
  for (const r of data.rentals) {
    assert.equal(balance(r), r.id === lease ? 1400 : 0);
    assert.deepEqual(
      confirmationLookup(confirmationNumber(r.id), data.rentals),
      [r],
    );
  }
  const input = (
    await db.query("select lot_performance('performance','{}') as data")
  ).rows[0].data;
  const report = performanceReport(input, today, today);
  assert.deepEqual(report.tenders, {
    Cash: 6500,
    Zelle: zelle * 100,
    "Wire transfer": 0,
    Square: 6150,
    "Third-party site": 0,
  });
  assert.equal(report.collections.Zelle, 61500);
  // A refund of a prior period's payment leaves the collection shares intact.
  const sample = input.payments[0];
  const mixed = performanceReport(
    {
      ...input,
      payments: [
        { ...sample, amount: 100, method: "Cash" },
        { ...sample, id: -1, amount: -20, method: "Square", kind: "refund" },
      ],
    },
    today,
    today,
  );
  assert.deepEqual(mixed.collections, {
    Cash: 10000,
    Square: 0,
    "Wire transfer": 0,
    "Third-party site": 0,
    Zelle: 0,
  });
  assert.equal(mixed.tenders.Square, -2000);
  assert.equal(mixed.totals.receipts, 8000);
  assert.equal(report.totals.expenses, 600);
  assert.equal(report.totals.receipts, (65 + zelle + 61.5) * 100);
  // The 25-hour truck started before today. Its $61.50 split belongs to today.
  assert.equal(report.totals.charges, 207000);
  assert.equal(
    performanceReport(input, date(-2), today).totals.charges,
    213150,
  );
  assert.deepEqual(
    report.balances.map((b) => [b.rental, b.amount]),
    [[lease, 140000]],
  );
  assert.equal(
    report.spaces.reduce((s, r) => s + r.receipts, 0),
    report.totals.receipts,
  );
  console.log(
    "Receipts",
    report.totals.receipts / 100,
    "net",
    (report.totals.receipts - 600) / 100,
    "outstanding lease",
    1400,
  );
}
await reconcile(615);
await login(3);
await post("refund", {
  original: noShowPayment.record,
  amount: 10,
  reason: "Approved no-show refund",
});
await assert.rejects(post("closeDay", close), /changed/);
const recount = {
  ...close,
  Zelle: 605,
  lastReceipt: Math.max(...(await read()).payments.map((p) => p.id)),
};
await post("closeDay", recount);
const revised = await read();
assert.equal(revised.closes.length, 2);
assert.equal(
  revised.closes.find((c) => c.id === final.closes[0].id).expected.Zelle,
  615,
);
assert.deepEqual(
  revised.closes.find((c) => c.id !== final.closes[0].id).expected,
  { ...expected, Zelle: 605 },
);
await reconcile(605);
console.log("Refund, stale close protection and recount passed");
await db.close();
