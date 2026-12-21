import { PGlite } from "@electric-sql/pglite";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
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
// Customer document links are the only route open to visitors.
await assert.rejects(query("shared_document('not-a-link')"), /not valid/);
await assert.rejects(
  query("(select count(*) from document_links)"),
  /permission denied/,
);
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
const action = async (op, payload = {}) =>
  (
    await db.query("select parking($1,$2) as value", [
      op,
      JSON.stringify(payload),
    ])
  ).rows[0].value;
// A customer's payment method may change after the booking. Test the
// payment and the itemized fee together through the hosted session gate.
const dailyBooking = {
  name: "Card checkout",
  space: 16,
  ratePlan: "standard",
  price: 30,
  terms: "departure",
  departureDate: await query(
    "(now() at time zone 'America/New_York')::date::text",
  ),
};
await assert.rejects(
  action("walk", { ...dailyBooking, ratePlan: "credit", price: 31 }),
  /daily parking rate/,
);
const cardStay = (await action("walk", dailyBooking)).rental;
const getCard = async () =>
  (await action("read")).rentals.find((x) => x.id === cardStay);
const cardData = {
  rental: cardStay,
  lastReceipt: 0,
  revision: (await getCard()).revision,
  parts: JSON.stringify([{ method: "Square", amount: "30.00" }]),
  cardRate: "5",
  cardFee: "1.50",
  confirmCardFee: "yes",
};
const collect = (changes = {}) =>
  action("collect", { ...cardData, ...changes });
await assert.rejects(collect({ cardRate: "7", cardFee: "2.10" }), /fixed 5/);
await assert.rejects(collect({ cardFee: "1.49" }), /processing fee/);
await assert.rejects(collect({ confirmCardFee: "no" }), /eligible/);
for (const parts of [
  [{ method: "Cash", amount: 30 }],
  [{ method: "Zelle", amount: 30 }],
  [
    { method: "Square", amount: 20 },
    { method: "Cash", amount: 10 },
  ],
])
  await assert.rejects(collect({ parts: JSON.stringify(parts) }), /eligible/);
await assert.rejects(
  collect({
    parts: JSON.stringify([{ method: "Square", amount: 31 }]),
    cardFee: 1.55,
  }),
  /exceeds/,
);
assert.equal((await getCard()).charges.length, 0);
const cardPayment = await collect();
assert.equal(cardPayment.total, 31.5);
const assessed = await getCard();
assert.equal(assessed.price, 30);
assert.equal(assessed.charges[0].amount, 1.5);
assert.equal(assessed.charges[0].cardReceipt, cardPayment.record);
assert.equal(assessed.charges[0].description, "Card processing fee (5%)");
await assert.rejects(collect(), /changed/);
await assert.rejects(
  action("removeCharge", {
    rental: cardStay,
    original: 1,
    revision: assessed.revision,
    reason: "Remove",
  }),
  /original card payment/,
);
const { token: cardLink } = await action("shareLink", {
  rental: cardStay,
  kind: "Invoice",
});
const linkedCharges = async () =>
  (await query("shared_document('" + cardLink + "')")).rentals[0].charges;
assert.equal(
  (await linkedCharges())[0].description,
  "Card processing fee (5%)",
);
const reverseCard = {
  original: cardPayment.record,
  reason: "Changed payment method",
};
await action("refund", { ...reverseCard, amount: 10 });
assert.deepEqual(
  (await linkedCharges()).map((x) => x.amount),
  [1.02],
);
await action("correction", { ...reverseCard, amount: 21.5 });
assert.deepEqual(await linkedCharges(), []);
assert.equal(
  (await getCard()).charges.reduce(
    (sum, x) => sum + Math.round(x.amount * 100),
    0,
  ),
  0,
);
await action("payment", { rental: cardStay, method: "Cash", amount: 30 });
console.log(
  "Credit fee, rounding, tender restrictions, stale requests, invoice links and adjustments passed",
);
// Split payments keep the base balance separate from per-receipt fees.
const splitStay = (await action("walk", { ...dailyBooking, space: 17 })).rental;
const splitState = async () => {
  const data = await action("read");
  const stay = data.rentals.find((x) => x.id === splitStay);
  const payments = data.payments.filter((x) => x.rental === splitStay);
  return {
    payments,
    stay,
    version: {
      rental: splitStay,
      revision: stay.revision,
      lastReceipt: payments[0]?.id || 0,
    },
  };
};
const splitVersion = (await splitState()).version;
const split = {
  ...splitVersion,
  parts: JSON.stringify([
    { method: "Cash", amount: 15 },
    { method: "SquareFee", amount: 15 },
  ]),
  cardFee: "0.75",
};
await assert.rejects(collect({ ...split, cardFee: 1.5 }), /processing fee/);
await assert.rejects(collect({ ...split, confirmCardFee: "no" }), /eligible/);
await assert.rejects(
  action("collect", { ...splitVersion, parts: split.parts }),
  /eligible/,
);
await assert.rejects(
  collect({
    ...split,
    parts: JSON.stringify([
      { method: "SquareFee", amount: 15 },
      { method: "Cash", amount: 16 },
    ]),
  }),
  /exceeds/,
);
assert.equal((await splitState()).payments.length, 0);
assert.equal((await splitState()).stay.charges.length, 0);
const collected = await collect(split);
assert.equal(collected.total, 30.75);
assert.equal(collected.cardFee, 0.75);
await assert.rejects(collect(split), /changed/);
const firstSplit = await splitState();
assert.deepEqual(
  firstSplit.payments.map((x) => [x.method, x.amount]),
  [
    ["Square", 15.75],
    ["Cash", 15],
  ],
);
assert.equal(firstSplit.stay.charges[0].cardReceipt, firstSplit.payments[0].id);
await action("refund", {
  original: firstSplit.payments[1].id,
  amount: 15,
  reason: "Reverse cash",
});
assert.deepEqual((await splitState()).stay.charges, firstSplit.stay.charges);
await action("refund", {
  original: firstSplit.payments[0].id,
  amount: 15.75,
  reason: "Reverse card",
});
const reversed = await splitState();
assert.deepEqual(
  reversed.stay.charges.map((x) => x.amount),
  [0.75, -0.75],
);
// Two credit receipts round independently. The middle no-fee card is unchanged.
const multi = await collect({
  ...reversed.version,
  parts: JSON.stringify([
    { method: "SquareFee", amount: "0.10" },
    { method: "Square", amount: "29.80" },
    { method: "SquareFee", amount: "0.10" },
  ]),
  cardFee: "0.02",
});
assert.equal(multi.total, 30.02);
const three = await splitState();
assert.deepEqual(
  three.payments.slice(0, 3).map((x) => x.amount),
  [0.11, 29.8, 0.11],
);
assert.deepEqual(
  three.stay.charges.slice(-2).map((x) => x.cardReceipt),
  [three.payments[2].id, three.payments[0].id],
);
console.log(
  "Split card receipts, rollback, no-fee tender, refund isolation and rounding passed",
);
// Run deletion through the same hosted session and role checks as the UI.
const unusedId = "00000000-0000-0000-0000-000000000003";
const deletion = {
  id: unusedId,
  confirm: unusedId,
  version: 1,
  reason: "Duplicate invite",
};
await db.exec(
  `reset role; insert into auth.users(id) values ('${unusedId}'); set role authenticated`,
);
await action("employee", {
  id: unusedId,
  version: 0,
  name: "Duplicate",
  role: "staff",
  reason: "Train",
});
await assert.rejects(
  action("deleteEmployee", { ...deletion, id: (await action("read")).me }),
  /own account/,
);
await assert.rejects(
  action("deleteEmployee", { ...deletion, confirm: "" }),
  /Confirm/,
);
await assert.rejects(
  action("deleteEmployee", { ...deletion, reason: "" }),
  /reason/,
);
await assert.rejects(
  action("deleteEmployee", { ...deletion, version: 2 }),
  /changed/,
);
await actor(2, "aal1");
await query("employee_session('start')");
await assert.rejects(action("deleteEmployee", deletion), /Admin required/);
await actor(1, "aal2");
await db.exec(`reset role;
  insert into expenses(employee,amount,day,category,description)
    values ('${unusedId}',1,current_date,'Test','Fixture');
  set role authenticated`);
await assert.rejects(action("deleteEmployee", deletion), /Disable access/);
assert.ok((await action("read")).employees.some((e) => e.id === unusedId));
await db.exec(
  `reset role; delete from expenses where employee='${unusedId}'; set role authenticated`,
);
assert.deepEqual(await action("deleteEmployee", deletion), {
  deleted: unusedId,
});
await assert.rejects(action("deleteEmployee", deletion), /changed/);
await db.exec("reset role");
assert.equal(
  await query(`exists(select from auth.users where id='${unusedId}')`),
  false,
);
assert.equal(
  await query(`exists(select from employees where id='${unusedId}')`),
  false,
);
assert.equal(
  await query(
    `(select details->'input'->>'reason' from events where action='employee' and details->'input'->>'role'='deleted')`,
  ),
  deletion.reason,
);
await db.exec("set role authenticated");
async function departurePreview(name) {
  const { rental } = await action("walk", {
    space: 2,
    name,
    terms: "departure",
    price: 30,
    ratePlan: "standard",
    departureDate: await query(
      "(now() at time zone 'America/New_York')::date::text",
    ),
  });
  await db.exec(
    "reset role;update rentals set checked_in=now()-interval '52 hours',arrival=now()-interval '52 hours' where id=" +
      rental +
      ";set role authenticated",
  );
  const stay = (await action("read")).rentals.find((x) => x.id === rental);
  return {
    rental,
    actualCheckout: new Date(
      Date.parse(stay.checked_in) + 86400000,
    ).toISOString(),
    reason: "Driver left yesterday",
    revision: stay.revision,
    lastReceipt: 0,
    confirmExtraDays: 0,
    confirmBackdate: "yes",
  };
}
const back = await departurePreview("Fictional departure");
const { rental } = back;
const saved = async () =>
  (await action("read")).rentals.find((x) => x.id === rental);
const entered = Date.parse((await saved()).checked_in);
const finish = (p = {}) => action("backdate", { ...back, ...p });
await assert.rejects(finish({ reason: "  " }), /reason/);
await assert.rejects(
  finish({ actualCheckout: new Date(entered).toISOString() }),
  /after check-in/,
);
await assert.rejects(
  finish({ actualCheckout: new Date(Date.now() + 60000).toISOString() }),
  /past/,
);
await assert.rejects(finish({ revision: "old" }), /changed/);
await assert.rejects(
  finish({ actualCheckout: new Date(entered + 86401000).toISOString() }),
  /changed/,
);
await assert.rejects(finish({ confirmBackdate: "no" }), /changed/);
const receipt = await action("payment", {
  rental,
  amount: 30,
  method: "Zelle",
});
await assert.rejects(finish(), /changed/);
back.lastReceipt = receipt.record;
await finish();
const closed = await saved();
assert.equal(closed.state, "closed");
assert.equal(closed.price, 30);
assert.equal(Date.parse(closed.checked_out), entered + 86400000);
const auditEntry = (await action("history", { rental }))[0];
assert.equal(auditEntry.reason, back.reason);
assert.equal(auditEntry.action, "checkout");
assert.ok(auditEntry.actor && auditEntry.at);
await assert.rejects(finish(), /active/);
// Staff create a link through the hosted session; a visitor opens it without one.
const receiptLink = await action("shareLink", { rental, kind: "Receipt" });
await db.exec("reset role; set role anon");
const visitor = await query("shared_document('" + receiptLink.token + "')");
assert.deepEqual(
  visitor.rentals.map((x) => x.id),
  [rental],
);
await assert.rejects(query("parking('read')"), /permission denied/);
await db.exec("reset role; set role authenticated");
console.log(
  "Admin backdate, 24-hour boundary, stale preview, payment and audit passed",
);
// An existing stay enters as one transaction, including any old receipts.
const today = await query(
  "(now() at time zone 'America/New_York')::date::text",
);
const priorDay = await query(
  "((now() at time zone 'America/New_York')::date-1)::text",
);
const arrived = new Date(Date.now() - 49 * 3600000).toISOString();
const prior = {
  name: "Prior daily",
  plate: "BUS-321",
  space: 5,
  actualArrival: arrived,
  ratePlan: "standard",
  terms: "departure",
  price: 90,
  confirmPrior: "yes",
  reason: "Already parked at launch",
};
const payment = { day: priorDay, method: "Zelle", amount: "40", month: 1 };
const startPrior = (changes = {}) =>
  action("priorWalk", { ...prior, ...changes });
const receipts = (...items) => ({ priorPayments: JSON.stringify(items) });
await assert.rejects(
  startPrior({ actualArrival: new Date(Date.now() + 60000).toISOString() }),
  /past/,
);
await assert.rejects(startPrior({ confirmPrior: "no" }), /confirm/);
await assert.rejects(startPrior({ price: 60 }), /daily/);
await assert.rejects(startPrior({ space: 2 }), /overlaps/);
await assert.rejects(
  startPrior(receipts({ ...payment, day: today })),
  /before today/,
);
await assert.rejects(
  startPrior(receipts(payment, { ...payment, amount: "51" })),
  /exceeds/,
);
assert.ok(!(await action("read")).customers.some((c) => c.name === prior.name));
const existing = await startPrior(receipts(payment));
const snapshot = await action("read");
const savedPrior = snapshot.rentals.find((x) => x.id === existing.rental);
assert.equal(savedPrior.state, "active");
assert.equal(Date.parse(savedPrior.checked_in), Date.parse(arrived));
assert.equal(savedPrior.billed_days, 3);
assert.equal(savedPrior.extra_days, 0);
assert.equal(savedPrior.price, 90);
const priorReceipt = snapshot.payments.filter(
  (x) => x.rental === existing.rental,
);
assert.equal(priorReceipt.length, 1);
assert.equal(priorReceipt[0].amount, 40);
assert.equal(priorReceipt[0].created.slice(0, 10), priorDay);
assert.equal(
  (await action("history", { rental: existing.rental }))[0].reason,
  prior.reason,
);
await assert.rejects(startPrior(), /already assigned/);
const fixed = await startPrior({
  space: 8,
  plate: "FIXED-8",
  ratePlan: "fixed",
  price: 175,
});
assert.equal(
  (await action("read")).rentals.find((x) => x.id === fixed.rental).price,
  175,
);
assert.ok((await query("employee_session('check')")).expires);
await query("employee_session('lock')");
await assert.rejects(query("employee_session('check')"), /expired/);
await assert.rejects(query("employee_session('start')"), /expired/);
await actor(2, "aal1");
await db.exec(
  "reset role; update public.employees set role='manager' where id=auth.uid(); set role authenticated",
);
assert.equal((await query("employee_session('status')")).mfa, false);
await query("employee_session('start')");
assert.ok((await query("parking('read')")).timeline);
const preview = await departurePreview("Manager departure");
await assert.rejects(action("backdate", { ...preview, reason: "" }), /reason/);
await assert.rejects(
  action("backdate", { ...preview, confirmBackdate: "no" }),
  /changed/,
);
await action("backdate", preview);
const managerStay = (await action("read")).rentals.find(
  (x) => x.id === preview.rental,
);
assert.equal(managerStay.state, "closed");
assert.equal(
  Date.parse(managerStay.checked_out),
  Date.parse(preview.actualCheckout),
);
const [entry] = await action("history", { rental: preview.rental });
assert.equal(entry.actor, "Sam Demo");
assert.equal(entry.action, "checkout");
assert.equal(entry.reason, preview.reason);
await assert.rejects(action("deleteEmployee", deletion), /Admin required/);
const monthly = {
  space: 12,
  name: "Prior monthly",
  plate: "BUS-12",
  terms: "advance",
  actualArrival:
    (await query(
      "(date_trunc('month',now() at time zone 'America/New_York')-interval '2 months')::date::text",
    )) + "T16:00:00.000Z",
  ratePlan: "monthly",
  price: 900,
  monthlyRate: 300,
  departureDate: await query(
    "(date_trunc('month',now() at time zone 'America/New_York')+interval '1 month - 1 day')::date::text",
  ),
};
await assert.rejects(startPrior({ ...monthly, price: 300 }), /monthly dates/);
await assert.rejects(
  startPrior({ ...monthly, ...receipts({ ...payment, amount: 301 }) }),
  /monthly invoice/,
);
const contract = await startPrior({
  ...monthly,
  ...receipts({ ...payment, amount: 300 }, { ...payment, month: 2 }),
});
const afterImport = await action("read");
const agreement = afterImport.rentals.find((x) => x.id === contract.rental);
assert.equal(agreement.monthly_start, monthly.actualArrival.slice(0, 10));
assert.equal(agreement.months.length, 3);
assert.equal(agreement.months[2].end, monthly.departureDate);
assert.equal(agreement.price, 900);
assert.deepEqual(
  afterImport.payments
    .filter((x) => x.rental === contract.rental)
    .map((x) => [x.billing_month, x.amount]),
  [
    [2, 40],
    [1, 300],
  ],
);
const [priorEvent] = await action("history", { rental: contract.rental });
assert.equal(priorEvent.actor, "Sam Demo");
assert.equal(priorEvent.reason, prior.reason);
await action("renew", {
  rental: contract.rental,
  revision: agreement.revision,
  price: 300,
  arrivalDate: await query(
    "(date_trunc('month',now() at time zone 'America/New_York')+interval '1 month')::date::text",
  ),
  departureDate: await query(
    "(date_trunc('month',now() at time zone 'America/New_York')+interval '2 months - 1 day')::date::text",
  ),
});
const extended = (await action("read")).rentals.find(
  (x) => x.id === contract.rental,
);
assert.equal(extended.months.length, 4);
assert.equal(extended.price, 1200);
assert.equal(extended.monthly_start, agreement.monthly_start);
await collect({
  rental: contract.rental,
  revision: extended.revision,
  billingMonth: 2,
  lastReceipt: Math.max(
    ...afterImport.payments
      .filter((x) => x.rental === contract.rental)
      .map((x) => x.id),
  ),
  parts: JSON.stringify([
    { method: "SquareFee", amount: 100 },
    { method: "Zelle", amount: 50 },
  ]),
  cardFee: 5,
});
const withMonthlyFee = (await action("read")).rentals.find(
  (x) => x.id === contract.rental,
);
assert.equal(withMonthlyFee.charges[0].month, 2);
assert.equal(withMonthlyFee.charges[0].amount, 5);
console.log(
  "Backdated daily, fixed and monthly check-ins, receipts, overlap, rollback and role checks passed",
);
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
await assert.rejects(startPrior({ space: 13 }), /Admin or manager required/);
const staffPreview = await departurePreview("Staff departure");
await assert.rejects(
  action("backdate", staffPreview),
  /Admin or manager required/,
);
console.log("Manager backdate and audit passed, staff backdate denied");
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
  "reset role;update gt_internal.employee_sessions set touched=now()-interval '44 minutes';set role authenticated",
);
assert.ok((await query("employee_session('check')")).expires);
await db.exec(
  "reset role;update gt_internal.employee_sessions set touched=now()-interval '45 minutes';set role authenticated",
);
for (const q of [
  "customer_history(1)",
  "employee_session('check')",
  "employee_session('touch')",
  "employee_session('start')",
  "parking('read')",
])
  await assert.rejects(query(q), /expired/);
await db.exec(
  "reset role;update auth.sessions set created_at=now()-interval '13 hours';set role authenticated",
);
await assert.rejects(query("employee_session('status')"), /expired/);
// One-click email stays in the fictional demo until a real sender is reviewed.
const delivery = readFileSync("app/delivery.ts", "utf8");
assert.match(delivery, /export const directEmail = demo && !localTrial;/);
// Staging deploys delete the demo route before testing, so check it only when present.
if (existsSync("app/api/demo/route.ts")) {
  const demoRoute = readFileSync("app/api/demo/route.ts", "utf8");
  assert.match(
    demoRoute,
    /NEXT_PUBLIC_LOCAL_TRIAL === "true"\)\s*return fail\(/,
  );
  assert.match(demoRoute, /\x27delivered\x27,false/);
}
await db.close();
console.log("Hosted session, MFA, attachment and permissions checks passed");
