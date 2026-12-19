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
  "supabase/migrations/20261218075730_inspection_mark_empty.sql",
  "supabase/migrations/20261218160954_delete_unused_employee.sql",
  "supabase/migrations/20261218201500_group_billing_links.sql",
  "supabase/migrations/20261218233000_extra_charges.sql",
])
  await db.exec(readFileSync(f, "utf8"));
const call = async (op, p = {}) =>
  (await db.query("select parking($1,$2) as result", [op, JSON.stringify(p)]))
    .rows[0].result;
const read = () => call("read");
await db.exec("set role anon");
await assert.rejects(read(),/permission denied/);
await db.exec("set role authenticated");
assert.equal((await read()).spaces.length,130);
await assert.rejects(db.query("select * from employees"),/permission denied/);
await db.exec("reset role");
assert.equal((await db.query("select count(*)::int as n from pg_proc where pronamespace='public'::regnamespace and prosecdef")).rows[0].n,0);
assert.deepEqual(
  (await read()).spaces.map((x) => x.id),
  Array.from({ length: 130 }, (_, i) => i + 1),
);
const originalLot = await read();
const older = originalLot.rentals.find((r) => r.state === "reserved");
const earlier = await call("history", { rental: older.id });
assert.equal(earlier.at(-1).legacy, true);
assert.equal(earlier.at(-1).after.space, older.space);
await call("details", {
  revision: older.revision,
  rental: older.id,
  customer: older.customer,
  vehicle: older.vehicle,
  ratePlan: "keep",
  terms: older.terms,
  notes: "Added after upgrade",
});
const afterUpgrade = await call("history", { rental: older.id });
assert.equal(afterUpgrade.at(-1).after.notes, older.notes);
assert.equal(afterUpgrade[0].after.notes, "Added after upgrade");
originalLot.rentals = (await read()).rentals;
const officeSql = readFileSync(
  "supabase/migrations/20261214223631_office_rows.sql",
  "utf8",
);
await db.exec(officeSql);
const revised = await read();
assert.deepEqual(
  revised.spaces.slice(0, 116),
  originalLot.spaces.slice(0, 116),
);
assert.deepEqual(revised.rentals, originalLot.rentals);
assert.deepEqual(revised.payments, originalLot.payments);
for (const [i, space] of revised.spaces.slice(116).entries()) {
  assert.equal(space.id, 117 + i);
  assert.equal(Math.round(space.x * 1520), 1104 + (i % 7) * 54);
  assert.equal(Math.round(space.y * 1480), i < 7 ? 1270 : 1350);
}
await call("layout", { space: 117, x: 0.75, y: 0.8, angle: 12 });
await db.exec(officeSql);
assert.equal(+(await read()).spaces[116].x, 0.75);
const data = {
  space: 2,
  name: "Test",
  plate: "T1",
  price: 90,
  terms: "advance",
  arrival: new Date(Date.now() + 3600000),
  departure: new Date(Date.now() + 7200000),
};
const a = await call("reserve", data);
{
 const stay=async()=> (await read()).rentals.find(x=>x.id===a.rental);
 const adjust=async(op,extra={})=>call(op,{rental:a.rental,revision:(await stay()).revision,reason:"Customer concession",month:1,amount:15,...extra});
 await db.exec("set demo.actor='00000000-0000-0000-0000-000000000002'");
 const revision=(await stay()).revision;
 await assert.rejects(adjust("discount",{reason:"   "}),/reason/);
 await assert.rejects(adjust("discount",{amount:0.001}),/positive/);
 await assert.rejects(adjust("discount",{month:2}),/invoice/);
 await adjust("discount");
 await assert.rejects(adjust("discount",{revision}),/changed/);
 await assert.rejects(adjust("discount",{amount:76}),/balance/);
 await assert.rejects(call("payment",{rental:a.rental,method:"Cash",amount:90}),/balance/);
 assert.equal((await stay()).price,90);
 const log=await call("history",{rental:a.rental});
 assert.equal(log[0].discount.amount,15);
 assert.equal(log[0].actor,"Sam Demo");
 await adjust("reverseDiscount",{original:1});
 await assert.rejects(adjust("reverseDiscount",{original:1}),/active discount/);
 assert.equal((await stay()).discounts[1].amount,-15);
 await db.exec("set demo.actor='00000000-0000-0000-0000-000000000001'");
}
const adjacent = await call("reserve", {
  ...data,
  arrival: data.departure,
  departure: new Date(Date.now() + 10800000),
});
await assert.rejects(
  call("reserve", {
    ...data,
    arrival: new Date(Date.now() + 1800000),
    departure: new Date(Date.now() + 14400000),
  }),
  /already assigned/,
);
await call("cancel", { rental: adjacent.rental, reason: "test boundary" });
const staff = "set demo.actor='00000000-0000-0000-0000-000000000002'";
const admin = staff.replace("2", "1");
await db.exec(staff);
await assert.rejects(call("reserve", data), /already assigned/);
await assert.rejects(
  call("layout", { space: 2, x: 0.3, y: 0.5, angle: 0 }),
  /Admin/,
);
assert.equal(
  (await read()).payments.filter((p) => p.rental === a.rental).length,
  0,
);
const pay = await call("payment", { ...a, amount: 45, method: "Cash" });
await call("checkin", a);
await call("move", { ...a, space: 5 });
await db.exec(admin);
await call("layout", { space: 5, x: 0.4, y: 0.5, angle: 10 });
await call("correction", { original: pay.record, amount: 10, reason: "typo" });
await db.exec(
  "update rentals set arrival=now()-interval '2 hours',departure=now()-interval '1 hour' where space=5",
);
await assert.rejects(call("walk", { ...data, space: 5 }), /already assigned/);
const d = await read(),
  r = d.rentals.find((r) => r.id === a.rental);
assert.equal(r.customer, a.customer);
assert.equal(r.space, 5);
assert.equal(r.state, "active");
assert.equal(+d.spaces[4].x, 0.4);
assert.equal(
  d.payments.filter((p) => p.rental === r.id).reduce((s, p) => s + p.amount, 0),
  35,
);
assert.equal(
  (
    await db.query(
      "select * from events where action='correction' and details->'input'->>'reason'='typo'",
    )
  ).rows.length,
  1,
);
await call("checkout", a);
await call("walk", { ...data, space: 5 });
const start = new Date("2034-05-10T12:00:00Z");
const end = new Date(+start + 86400000);
const quote = {
  ...data,
  space: 127,
  arrival: start,
  departure: end,
  ratePlan: "standard",
  price: 30,
};
const daily = await call("reserve", quote);
const saved = async (id) => (await read()).rentals.find((r) => r.id === id);
assert.equal((await saved(daily.rental)).billed_days, 1);
const longer = new Date(+end + 60000);
await call("extend", { rental: daily.rental, departure: longer });
assert.equal((await saved(daily.rental)).price, 60);
const card = { ...quote, space: 128, departure: longer, ratePlan: "credit" };
await assert.rejects(call("reserve", card), /duration changed/);
const cc = await call("reserve", { ...card, price: 62 });
assert.equal((await saved(cc.rental)).billed_days, 2);
const monthly = await call("reserve", {
  ...quote,
  space: 129,
  ratePlan: "monthly",
  price: 475.25,
});
assert.equal((await saved(monthly.rental)).price, 475.25);
const dates = {
  space: 125,
  name: "Date test",
  terms: "advance",
  ratePlan: "standard",
  price: 30,
  arrivalDate: "2035-11-04",
  departureDate: "2035-11-05",
};
const dated = await call("reserve", dates);
const stay = await saved(dated.rental);
assert.equal(stay.billed_days, 1);
assert.equal(stay.departure_date, dates.departureDate);
assert.equal(
  new Date(stay.departure).toISOString(),
  "2035-11-06T05:00:00.000Z",
);
await assert.rejects(
  call("reserve", { ...dates, arrivalDate: dates.departureDate }),
  /already assigned/,
);
const same = await call("reserve", {
  ...dates,
  arrivalDate: "2035-11-06",
  departureDate: "2035-11-06",
});
assert.equal((await saved(same.rental)).billed_days, 1);
await call("extend", { rental: same.rental, departureDate: "2035-11-08" });
assert.equal((await saved(same.rental)).price, 60);
const today = (
  await db.query(
    "select (now() at time zone 'America/New_York')::date::text as today",
  )
).rows[0].today;
const walk = await call("walk", {
  space: 124,
  name: "Day pass",
  terms: "departure",
  departureDate: today,
  price: 31,
  ratePlan: "credit",
});
assert.equal((await saved(walk.rental)).billed_days, 1);
{
 const id=walk.rental;
 const elapsed=async (seconds)=> (await db.query("select gt_internal.extra_days(r,checked_in+($2::int * interval '1 second')) as days from rentals r where id=$1",[id,seconds])).rows[0].days;
 assert.deepEqual(await Promise.all([86399,86400,86401,172800,172801].map(elapsed)),[0,0,1,1,2]);
 await db.query("update rentals set checked_in=now()-interval '25 hours' where id=$1",[id]);
 const current=await saved(id);
 assert.equal(current.extra_days,1);
 await assert.rejects(call("checkout",{rental:id}),/extra days/);
 await assert.rejects(call("checkout",{rental:id,confirmExtraDays:2,revision:current.revision}),/extra days/);
 await assert.rejects(call("checkout",{rental:id,confirmExtraDays:1,revision:"stale"}),/extra days/);
 assert.equal((await saved(id)).state,"active");
 await call("checkout",{rental:id,confirmExtraDays:1,revision:current.revision});
 assert.equal((await saved(id)).price,62);
 assert.equal((await saved(id)).billed_days,2);
 assert.equal((await saved(id)).extra_days,0);
 await assert.rejects(call("checkout",{rental:id}),/Invalid action/);
}
await call("reserve", {
  ...dates,
  space: 124,
  arrivalDate: today,
  departureDate: today,
});
const edit = (row, arrivalDate, departureDate) =>
  call("reschedule", {
    rental: row.id,
    previousArrival: row.arrival,
    previousDeparture: row.departure,
    previousSpace: row.space,
    previousState: row.state,
    arrivalDate,
    departureDate,
  });
await assert.rejects(
  edit(stay, "2035-11-04", "2035-11-06"),
  /already assigned/,
);
assert.deepEqual(await saved(stay.id), stay);
await call("payment", { rental: stay.id, method: "Cash", amount: 15 });
await edit(stay, "2035-11-01", "2035-11-04");
const moved = await saved(stay.id);
assert.equal(moved.price, 90);
assert.equal(moved.customer, stay.customer);
assert.equal(moved.space, stay.space);
assert.equal(moved.departure_date, "2035-11-04");
assert.equal(
  (await read()).payments.find((p) => p.rental === stay.id).amount,
  15,
);
await assert.rejects(edit(stay, "2035-11-02", "2035-11-04"), /stay changed/);
await edit(moved, "2035-11-02", "2035-11-02");
assert.equal((await saved(stay.id)).price, 30);
await edit(await saved(monthly.rental), "2035-10-01", "2035-11-01");
assert.equal((await saved(monthly.rental)).price, 475.25);
await assert.rejects(edit(await saved(walk.rental), today, today), /status/);
const parked = await call("walk", {
  space: 123,
  name: "Edit demo",
  terms: "advance",
  departureDate: "2035-01-01",
  ratePlan: "monthly",
  price: 300,
});
const activeStay = await saved(parked.rental);
await assert.rejects(edit(activeStay, today, today), /already recorded/);
await edit(activeStay, undefined, today);
assert.equal((await saved(parked.rental)).checked_in, activeStay.checked_in);
await call("payment", { rental: cc.rental, method: "Square", amount: 62 });
await assert.rejects(
  edit(await saved(cc.rental), "2035-11-01", "2035-11-02"),
  /below payments/,
);
// Staff can correct a stay without overwriting either shared profile.
await db.exec("set demo.actor='00000000-0000-0000-0000-000000000002'");
const before = await saved(dated.rental);
const records = await read();
const car = records.vehicles.find((v) => v.customer !== before.customer);
const owner = records.customers.find((c) => c.id === car.customer);
const change = {
  bookingName: "Updated Contact",
  rental: before.id,
  revision: before.revision,
  customer: owner.id,
  vehicle: car.id,
  terms: "departure",
  notes: "Updated",
  ratePlan: "credit",
  price: 31,
};
await assert.rejects(call("details", change), /Confirm the payment/);
change.confirmPayments = "on";
await assert.rejects(call("details", change), /reason/);
change.reason = "Card selected";
await assert.rejects(
  call("details", { ...change, customer: before.customer }),
  /vehicle belonging/,
);
await assert.rejects(
  call("details", { ...change, price: 32 }),
  /Review the new price/,
);
await assert.rejects(
  call("details", { ...change, ratePlan: "fixed", price: 10 }),
  /below payments/,
);
await call("details", change);
const revisedStay = await saved(before.id);
assert.equal(revisedStay.price, 31);
assert.equal(revisedStay.customer, owner.id);
assert.equal(revisedStay.vehicle, car.id);
assert.equal(revisedStay.notes, "Updated");
assert.equal(revisedStay.terms, "departure");
assert.equal(revisedStay.arrival, before.arrival);
assert.equal(revisedStay.departure, before.departure);
assert.deepEqual((await read()).payments, records.payments);
assert.deepEqual((await read()).customers, records.customers);
assert.deepEqual((await read()).vehicles, records.vehicles);
await assert.rejects(call("details", change), /Stay changed/);
assert.equal(
  (
    await db.query(
      "select details->'input'->>'reason' as reason from events where action='details' and details->>'rental'=$1",
      [String(before.id)],
    )
  ).rows[0].reason,
  change.reason,
);
await call("details", {
  ...change,
  revision: revisedStay.revision,
  price: 475.25,
  ratePlan: "monthly",
  reason: "Monthly deal",
});
const deal = await saved(before.id);
await call("details", {
  ...change,
  revision: deal.revision,
  ratePlan: "keep",
  notes: "Notes only",
});
assert.equal((await saved(before.id)).price, 475.25);
await call("editProfile", {
  customer: owner.id,
  revision: owner.revision,
  name: "Updated profile",
  phone: "555-0100",
});
await call("editVehicle", {
  customer: owner.id,
  vehicle: car.id,
  revision: car.revision,
  plate: "demo100",
});
assert.equal(
  (await read()).customers.find((c) => c.id === owner.id).name,
  "Updated profile",
);
assert.equal(
  (await read()).vehicles.find((v) => v.id === car.id).plate,
  "DEMO100",
);
await assert.rejects(
  call("editVehicle", {
    customer: owner.id,
    vehicle: car.id,
    revision: car.revision,
    plate: "old",
  }),
  /Vehicle changed/,
);
await assert.rejects(
  call("details", { ...change, rental: walk.rental }),
  /status/,
);
const history = async (rental) => call("history", { rental });
const trail = await history(before.id);
assert.deepEqual(
  trail.map((e) => e.action),
  [
    "editVehicle",
    "editProfile",
    "details",
    "details",
    "details",
    "reschedule",
    "reschedule",
    "payment",
    "reserve",
  ],
);
assert.equal(trail[4].actor, "Sam Demo");
assert.equal(trail[4].reason, change.reason);
assert.equal(trail[4].before.price, 30);
assert.equal(trail[4].after.price, 31);
assert.equal(trail[0].before.plate, car.plate);
assert.equal(trail[0].after.plate, "DEMO100");
assert.equal(trail.at(-1).actor, "Alex Demo");
assert.equal(trail[7].payment.amount, 15);
assert(trail.every((e) => Number.isFinite(Date.parse(e.at))));
assert(!(await history(same.rental)).some((e) => e.action === "details"));
const financial = await history(a.rental);
assert(
  financial.some(
    (e) =>
      e.action === "correction" && e.reason === "typo" && e.payment.amount < 0,
  ),
);
await db.exec("update employees set role='staff' where id=auth.uid()");
const fleet = (
  await call("customer", {
    name: "Fleet Test",
    company: "on",
    billingAddress: "101 Test Drive",
  })
).customer;
const driver = (await call("contact", { customer: fleet, name: "Demo Driver" }))
  .record;
const auth = { customer: fleet, contact: driver };
await assert.rejects(call("authorize", auth), /Confirm/);
const group = {
  bookingName: "Fleet Contact",
  customer: fleet,
  arrivalDate: "2038-12-12",
  departureDate: "2038-12-14",
  ratePlan: "credit",
  price: 62,
  terms: "advance",
  units: JSON.stringify([{ space: 113 }, { space: 116 }]),
};
const reserveGroup = (...spaces) =>
  call("groupReserve", {
    ...group,
    units: JSON.stringify(spaces.map((space) => ({ space }))),
  });
await assert.rejects(reserveGroup(113, 113), /assigned/);
await assert.rejects(reserveGroup(113, 10), /unavailable/);
assert.equal(
  (await read()).rentals.filter((x) => x.customer === fleet).length,
  0,
);
await assert.rejects(
  call("groupReserve", { ...group, bookingName: "  " }),
  /person/,
);
const { rentals: ids } = await call("groupReserve", group);
assert.equal((await saved(ids[0])).booking_name, "Fleet Contact");
assert.equal((await saved(ids[1])).booking_name, "Fleet Contact");
assert.equal(new Set(ids).size, 2);
const fleetData = await read();
assert.equal(
  fleetData.customers.find((c) => c.id === fleet).billing_address,
  "101 Test Drive",
);
assert.equal(
  fleetData.rentals.filter((x) => x.group_id === ids[0] && x.price === 62)
    .length,
  2,
);
// Group leases run the single lease checks for every space, all or nothing.
const leaseGroup = {
  ...group,
  arrivalDate: "2039-01-03",
  departureDate: "2039-07-02",
  ratePlan: "lease",
  price: 1500,
  terms: "advance",
  units: JSON.stringify([{ space: 120 }, { space: 121 }, { space: 122 }]),
};
await assert.rejects(call("groupReserve", { ...leaseGroup, ratePlan: "yearly" }), /group rate/);
await assert.rejects(call("groupReserve", { ...leaseGroup, price: 0 }), /full-term amount/);
const { rentals: leases } = await call("groupReserve", leaseGroup);
const leaseRows = (await read()).rentals.filter((x) => leases.includes(x.id));
assert.equal(leaseRows.length, 3);
assert.ok(leaseRows.every((x) => x.lease_type === "term" && x.price === 1500 &&
  x.group_id === leases[0] && x.terms === "advance" && !x.rate_plan));

// Customer links: staff create them through parking; customers open them with
// only the random code, which the database keeps as a hash.
const shareLink = (p) => call("shareLink", { rental: leases[1], kind: "Invoice", ...p });
const shared = async (token) =>
  (await db.query("select shared_document($1) as value", [token])).rows[0].value;
await assert.rejects(shareLink({ kind: "Receipt", wholeGroup: "true" }), /group invoice or confirmation/);
await assert.rejects(shareLink({ kind: "Statement" }), /invoice, receipt or confirmation/);
await assert.rejects(shareLink({ kind: "Receipt" }), /Record a payment/);
await assert.rejects(shareLink({ kind: "Confirmation", period: 1 }), /billing period/);
const groupLink = await shareLink({ wholeGroup: "true" });
assert.match(groupLink.token, /^[A-Za-z0-9_-]{43}$/);
assert.deepEqual(
  (await db.query(
    "select rental,whole_group,kind,opens,token_hash=sha256(convert_to($1,'UTF8')) as hashed,expires-created as lasts from document_links where id=$2",
    [groupLink.token, groupLink.id],
  )).rows[0],
  { rental: leases[0], whole_group: true, kind: "Invoice", opens: 0, hashed: true, lasts: "30 days" },
);
await db.exec("set role anon");
const opened = await shared(groupLink.token);
await assert.rejects(db.query("select * from document_links"), /permission denied/);
await assert.rejects(read(), /permission denied/);
await assert.rejects(call("documentLinks", { rental: leases[1] }), /permission denied/);
await db.exec("reset role");
assert.equal(opened.kind, "Invoice");
assert.equal(opened.wholeGroup, true);
assert.deepEqual(opened.rentals.map((x) => x.space), [120, 121, 122]);
assert.deepEqual(opened.customers.map((c) => c.id), [fleet]);
assert.ok(opened.rentals.every((x) => !("notes" in x) && !("revision" in x) && !("driver" in x)));
assert.equal((await db.query("select opens from document_links where id=$1", [groupLink.id])).rows[0].opens, 1);
await assert.rejects(shared("short"), /not valid/);
await assert.rejects(shared("A".repeat(43)), /expired or was turned off/);
const listed = await call("documentLinks", { rental: leases[2] });
assert.equal(listed.length, 1);
assert.equal(listed[0].id, groupLink.id);
assert.equal(listed[0].opens, 1);
await call("payment", { rental: leases[0], method: "Zelle", amount: 500 });
const receiptLink = await call("shareLink", { rental: leases[0], kind: "Receipt" });
const receiptDoc = await shared(receiptLink.token);
assert.deepEqual(receiptDoc.rentals.map((x) => x.id), [leases[0]]);
assert.deepEqual(Object.keys(receiptDoc.payments[0]).sort(),
  ["amount", "billing_month", "created", "id", "is_advance", "kind", "method", "rental"]);
assert.equal((await call("documentLinks", { rental: leases[1] })).length, 1);
await assert.rejects(call("revokeLink", { rental: leases[1], link: receiptLink.id }), /already off/);
await call("revokeLink", { rental: leases[2], link: groupLink.id });
await assert.rejects(shared(groupLink.token), /expired or was turned off/);
await assert.rejects(call("revokeLink", { rental: leases[2], link: groupLink.id }), /already off/);
await db.query("update document_links set created=now()-interval '31 days',expires=now()-interval '1 day' where id=$1", [receiptLink.id]);
await assert.rejects(shared(receiptLink.token), /expired/);
assert.deepEqual(
  (await db.query("select action from events where action in ('shareLink','revokeLink') order by id")).rows.map((x) => x.action),
  ["shareLink", "shareLink", "revokeLink"],
);
// A cancelled stay drops out of its group link; with none left the link stops.
const { rentals: pair } = await call("groupReserve", {
  ...group, arrivalDate: "2039-08-01", departureDate: "2039-08-03",
  units: JSON.stringify([{ space: 124 }, { space: 125 }]),
});
const pairLink = await call("shareLink", { rental: pair[1], kind: "Confirmation", wholeGroup: "true" });
await call("cancel", { rental: pair[0], reason: "Plans changed" });
assert.deepEqual((await shared(pairLink.token)).rentals.map((x) => x.space), [125]);
await assert.rejects(call("shareLink", { rental: pair[0], kind: "Confirmation" }), /current parking stay/);
await call("cancel", { rental: pair[1], reason: "Plans changed" });
await assert.rejects(shared(pairLink.token), /no longer available/);

const arrival = { rental: ids[0], driver };
await assert.rejects(call("checkin", arrival), /authorized/);
await assert.rejects(
  call("walk", { customer: fleet, space: 112, terms: "advance" }),
  /authorized/,
);
const foreign = (await call("customer", { name: "Other Fleet", company: "on" }))
  .customer;
const otherDriver = (
  await call("authorize", {
    customer: foreign,
    name: "Other Driver",
    confirmed: "on",
  })
).record;
await assert.rejects(
  call("checkin", { ...arrival, driver: otherDriver }),
  /authorized/,
);
await call("authorize", { ...auth, confirmed: "on" });
await call("checkin", arrival);
await assert.rejects(call("revokeDriver", auth), /Confirm/);
await call("revokeDriver", { ...auth, confirmed: "on" });
await assert.rejects(call("checkin", { rental: ids[1], driver }), /authorized/);
assert.equal(
  (await read()).rentals.find((x) => x.id === ids[0]).driver,
  driver,
);
assert((await history(ids[0])).some((e) => e.action === "revokeDriver"));
await call("checkin", {
  rental: ids[1],
  confirmed: "on",
  driverName: "Second Driver",
});
const request = {
  name: "Standby Demo",
  phone: "555-0101",
  arrivalDate: today,
  departureDate: today,
};
await assert.rejects(call("wait", { ...request, phone: "" }), /phone/);
await assert.rejects(call("handover", { note: " " }), /shift note/);
const noteId = (await call("handover", { note: "Check the board" })).record;
const waitId = (await call("wait", request)).record;
const board = await read();
assert(board.desk.some((x) => x.id === noteId && x.note === "Check the board"));
assert(board.desk.some((x) => x.id === waitId));
assert.equal(board.activity[0].action, "wait");
assert(!JSON.stringify(board.activity).includes("Check the board"));
const [free, spare] = board.spaces.filter(
  (s) =>
    !s.blocked &&
    !board.rentals.some(
      (r) => r.space === s.id && ["active", "reserved"].includes(r.state),
    ),
);
const pending = {
  ...request,
  terms: "advance",
  price: 30,
  ratePlan: "standard",
  waitId,
  space: free.id,
};
await assert.rejects(call("reserve", { ...pending, space: 10 }), /unavailable/);
assert((await read()).desk.some((x) => x.id === waitId));
const fromWait = await call("reserve", pending);
assert(!(await read()).desk.some((x) => x.id === waitId));
await assert.rejects(
  call("reserve", { ...pending, space: spare.id }),
  /already been handled/,
);
const future = await call("reserve", {
  ...pending,
  waitId: undefined,
  space: spare.id,
  arrivalDate: "2040-01-01",
  departureDate: "2040-01-01",
});
const mark = async (rental, reason = "Did not arrive") =>
  call("noShow", { rental, reason, revision: (await saved(rental)).revision });
await assert.rejects(mark(future.rental), /arrival date/);
await assert.rejects(mark(fromWait.rental, ""), /reason/);
await assert.rejects(
  call("noShow", {
    rental: fromWait.rental,
    reason: "Test",
    revision: "stale",
  }),
  /changed/,
);
await call("payment", { rental: fromWait.rental, amount: 30, method: "Cash" });
await mark(fromWait.rental);
const missed = await saved(fromWait.rental);
assert.equal(missed.no_show, true);
assert.equal(missed.state, "cancelled");
assert.equal(
  (await read()).payments.find((x) => x.rental === missed.id).amount,
  30,
);
assert.equal((await history(missed.id))[0].reason, "Did not arrive");
await call("reserve", { ...pending, waitId: undefined });
await call("completeNote", { item: noteId });
await assert.rejects(call("completeNote", { item: noteId }), /already/);
const removed = (await call("wait", request)).record;
await call("closeWait", { item: removed });
assert.equal((await read()).desk.length, 0);
const unused = (await read()).spaces.filter(
  (s) =>
    !s.blocked &&
    !board.rentals.some((r) => r.space === s.id) &&
    s.id !== spare.id &&
    s.id !== free.id,
);
const startMonth = {
  space: unused[0].id,
  name: "Month end demo",
  arrivalDate: "2040-01-31",
  departureDate: "2040-02-28",
  ratePlan: "monthly",
  price: 400,
  terms: "advance",
};
const agreement = (await call("reserve", startMonth)).rental;
const renewal = {
  rental: agreement,
  revision: (await saved(agreement)).revision,
  arrivalDate: "2040-02-29",
  departureDate: "2040-03-30",
  price: 425,
};
await assert.rejects(call("renew", renewal), /reason/);
renewal.reason = "Rate adjusted";
const conflictStay = await call("reserve", {
  ...startMonth,
  arrivalDate: "2040-03-10",
  departureDate: "2040-03-15",
});
await assert.rejects(call("renew", renewal), /already assigned/);
assert.equal((await saved(agreement)).price, 400);
await call("cancel", { rental: conflictStay.rental, reason: "Demo" });
await call("renew", renewal);
await assert.rejects(call("renew", renewal), /changed/);
const renewed = await saved(agreement);
assert.equal(renewed.price, 825);
assert.equal(renewed.months[1].due, "2040-02-29");
assert.equal(renewed.departure_date, "2040-03-30");
await call("renew", {
  rental: agreement,
  revision: renewed.revision,
  arrivalDate: "2040-03-31",
  departureDate: "2040-04-29",
  price: 425,
});
assert.equal((await saved(agreement)).months[2].due, "2040-03-31");
assert(
  (await history(agreement)).some(
    (e) => e.action === "renew" && e.reason === renewal.reason,
  ),
);
await assert.rejects(
  call("payment", {
    rental: agreement,
    amount: 410,
    billingMonth: 1,
    method: "Cash",
  }),
  /monthly invoice/,
);
const monthlyPayment = await call("payment", {
  rental: agreement,
  amount: 410,
  billingMonth: 2,
  method: "Cash",
});
assert.equal(
  (await read()).payments.find((p) => p.id === monthlyPayment.record)
    .billing_month,
  2,
);
await assert.rejects(
  call("details", { rental: agreement, ratePlan: "monthly", price: 1000 }),
  /fixed/,
);
{
 const apply=async(amount)=>call("discount",{rental:agreement,revision:(await saved(agreement)).revision,amount,month:2,reason:"Monthly concession"});
 await assert.rejects(apply(15.01),/balance/);
 await apply(15);
 assert.equal((await saved(agreement)).months[1].amount,425);
 await assert.rejects(call("payment",{rental:agreement,billingMonth:2,amount:1,method:"Cash"}),/balance/);
 await call("payment",{rental:agreement,billingMonth:3,amount:1,method:"Cash"});
}
const leaseInput = {
  ...startMonth,
  space: unused[1].id,
  ratePlan: "lease",
  price: 1400,
  arrivalDate: today,
  departureDate: "2040-12-31",
};
const leaseId = (await call("reserve", leaseInput)).rental;
const lease = await saved(leaseId);
assert.equal(lease.lease_type, "term");
assert.equal(lease.price, 1400);
assert.equal(lease.state, "reserved");
await assert.rejects(
  call("reserve", { ...startMonth, space: lease.space }),
  /already assigned/,
);
for (const op of [
  "move",
  "reschedule",
  "checkin",
  "noShow",
  "cancel",
  "renew",
  "checkout",
])
  await assert.rejects(call(op, { rental: leaseId, reason: "test" }), /leased/);
await call("reserve", {
  ...startMonth,
  space: lease.space,
  arrivalDate: "2041-01-01",
  departureDate: "2041-01-31",
});
await call("payment", { rental: leaseId, amount: 250, method: "Cash" });
const release = { rental: leaseId, revision: lease.revision };
await assert.rejects(call("endLease", release), /reason/);
await call("endLease", { ...release, reason: "Returned early" });
assert.equal((await saved(leaseId)).state, "closed");
assert.equal((await saved(leaseId)).price, 1400);
assert.equal((await history(leaseId))[0].reason, "Returned early");
await call("reserve", { ...startMonth, space: lease.space });
await db.exec("update employees set role='admin' where id=auth.uid()");
await call("refund", {
  original: monthlyPayment.record,
  amount: 30,
  reason: "Test",
});
assert.equal(
  (await read()).payments.find((p) => p.original === monthlyPayment.record)
    .billing_month,
  2,
);
const expiryId = (await call("reserve", { ...leaseInput, space: unused[2].id }))
  .rental;
await db.query(
  "update rentals set arrival=now()-interval '2 days', departure=now()-interval '1 day' where id=$1",
  [expiryId],
);
assert.equal((await saved(expiryId)).state, "closed");
await call("reserve", { ...leaseInput, space: unused[2].id });

const folioId = (await call("reserve", { ...startMonth, space: unused[3].id }))
  .rental;
const split = {
  rental: folioId,
  revision: (await saved(folioId)).revision,
  lastReceipt: 0,
  advance: "yes",
  parts: JSON.stringify([
    { method: "Cash", amount: 50 },
    { method: "Square", amount: 40.25 },
  ]),
};
const receiptsFor = async (id) =>
  (await read()).payments.filter((p) => p.rental === id);
await assert.rejects(
  call("collect", {
    ...split,
    parts: JSON.stringify([
      { method: "Cash", amount: 10 },
      { method: "Square", amount: 400 },
    ]),
  }),
  /exceeds/,
);
assert.equal((await receiptsFor(folioId)).length, 0);
await call("collect", split);
await assert.rejects(call("collect", split), /changed/);
const posted = await receiptsFor(folioId);
assert.equal(posted.length, 2);
assert.ok(posted.every((p) => p.is_advance && p.employee));
assert.equal((await saved(folioId)).price, 400);
const unknown = (
  await call("walk", {
    space: unused[4].id,
    name: "Flexible parking",
    terms: "departure",
  })
).rental;
await call("payment", {
  rental: unknown,
  advance: "yes",
  amount: 45,
  method: "Zelle",
});
await assert.rejects(
  call("price", { rental: unknown, ratePlan: "standard", price: 30 }),
  /below advances/,
);
const countInput = async () => {
  const result = (
    await db.query(
      "select max(id) as last,sum(amount) filter(where method='Cash') as cash,sum(amount) filter(where method='Zelle') as zelle,sum(amount) filter(where method='Square') as square from payments where (created at time zone 'America/New_York')::date=(now() at time zone 'America/New_York')::date",
    )
  ).rows[0];
  return {
    day: today,
    lastReceipt: result.last,
    Cash: Number(result.cash),
    Zelle: Number(result.zelle),
    Square: Number(result.square),
  };
};
const close = await countInput();
await assert.rejects(
  call("closeDay", { ...close, Cash: close.Cash + 1 }),
  /difference/,
);
await call("closeDay", close);
await assert.rejects(call("closeDay", close), /Already closed/);
await call("refund", {
  original: posted[0].id,
  amount: 1,
  reason: "Refund test",
});
await assert.rejects(call("closeDay", close), /changed/);
const recount = await countInput();
assert.equal(recount.Square, close.Square - 1);
await call("closeDay", {
  ...recount,
  Cash: close.Cash + 1,
  reason: "Recount variance",
});
assert.equal((await read()).closes.length, 2);
const inspect = async (action, p = {}) =>
  (
    await db.query("select inspect_lot($1,$2) as data", [
      "inspection" + action,
      JSON.stringify(p),
    ])
  ).rows[0].data;
const sweep = await inspect("Start");
await assert.rejects(inspect("Start"), /already open/);
const observation = (status, seen) => {
  const row = sweep.spaces.find((e) => e.expected.status === status);
  return {
    round: sweep.active,
    source: "Lot walk",
    space: row.space,
    expected: JSON.stringify(row.expected),
    seen,
  };
};
const away = observation("Checked in", "Empty");
await assert.rejects(inspect("Save", { ...away, expected: "{}" }), /changed/);
const firstCheck = (await inspect("Save", away)).checks[0];
assert.equal(firstCheck.observation, "Temporarily away");
assert.equal(firstCheck.flagged, false);
assert.equal((await saved(firstCheck.expected.rental)).state, "active");
await assert.rejects(inspect("Save", away), /already checked/);
const leasedCheck = await inspect("Save", observation("Leased", "Empty"));
assert.equal(leasedCheck.checks[0].flagged, false);
const unexpected = observation("No current assignment", "Vehicle present");
const issueRow = (
  await inspect("Save", {
    ...unexpected,
    source: "Camera",
    identifier: "TEST",
    photo: "data:image/jpeg;base64,/9j/AA==",
  })
).checks[0];
assert.ok(issueRow.flagged && issueRow.attached && !issueRow.photo);
assert.equal(
  await inspect("Photo", { id: issueRow.id }),
  "data:image/jpeg;base64,/9j/AA==",
);
await assert.rejects(
  inspect("Finish", { round: sweep.active, count: 3 }),
  /skipped/,
);
await inspect("Finish", {
  round: sweep.active,
  count: 3,
  note: "Partial test",
});
assert.equal((await inspect("Read")).checks.length, 1);
await inspect("Resolve", { id: issueRow.id, note: "Verified with office" });
await assert.rejects(
  inspect("Resolve", { id: issueRow.id, note: "Repeat" }),
  /no longer/,
);
assert.equal(
  (await inspect("Read", { round: sweep.active })).checks[0].resolution,
  "Verified with office",
);
// Mark the rest empty: open spaces only, all or nothing.
const bulk = await inspect("Start");
const openSpaces = bulk.spaces.filter((s) =>
  ["No current assignment", "Reserved", "Blocked"].includes(s.expected.status),
);
const onRecord = bulk.spaces.filter((s) =>
  ["Checked in", "Leased"].includes(s.expected.status),
);
assert.ok(openSpaces.length > 2 && onRecord.length > 0);
assert.equal(openSpaces.length + onRecord.length, bulk.spaces.length);
const empties = (rows, p = {}) =>
  inspect("Empty", {
    round: bulk.active,
    source: "Lot walk",
    spaces: JSON.stringify(
      rows.map((s) => ({ space: s.space, expected: s.expected })),
    ),
    ...p,
  });
await assert.rejects(empties([openSpaces[0], onRecord[0]]), /one at a time/);
await assert.rejects(
  empties([{ ...openSpaces[0], expected: { status: "Reserved", rental: 999 } }]),
  /changed/,
);
await assert.rejects(empties([openSpaces[0], openSpaces[0]]), /once/);
await assert.rejects(empties([openSpaces[0]], { source: "Guess" }), /Lot walk/);
await assert.rejects(empties([]), /Choose spaces/);
await assert.rejects(empties([openSpaces[0]], { round: sweep.active }), /closed/);
await inspect("Save", {
  round: bulk.active,
  source: "Camera",
  space: openSpaces[0].space,
  expected: JSON.stringify(openSpaces[0].expected),
  seen: "Vehicle present",
});
await assert.rejects(empties(openSpaces), /Progress changed/);
assert.equal(
  (await inspect("Read")).checks.filter((c) => c.round_id === bulk.active)
    .length,
  1,
);
const marked = (await empties(openSpaces.slice(1))).checks.filter(
  (c) => c.round_id === bulk.active,
);
assert.equal(marked.length, openSpaces.length);
const bulkMarked = marked.filter((c) => c.space !== openSpaces[0].space);
assert.ok(
  bulkMarked.every(
    (c) =>
      c.observation === "Empty" &&
      !c.flagged &&
      c.source === "Lot walk" &&
      c.note === "Marked empty with the other open spaces",
  ),
);
await assert.rejects(
  inspect("Finish", { round: bulk.active, count: openSpaces.length }),
  /skipped/,
);
await inspect("Finish", {
  round: bulk.active,
  count: openSpaces.length,
  note: "Bulk test",
});
const report = async (action, p = {}) =>
  (
    await db.query("select lot_reports($1,$2) as data", [
      "report" + action,
      JSON.stringify(p),
    ])
  ).rows[0].data;
const ticket = {
  kind: "Incident",
  occurred: today,
  space: issueRow.space,
  inspection: issueRow.id,
  title: "Damaged sign",
  note: "Sign bent",
  photo: "data:image/jpeg;base64,/9j/AA==",
};
const incident = await report("Create", ticket);
const repair = {
  kind: "Maintenance",
  occurred: today,
  space: unused[5].id,
  title: "Replace sign",
  note: "Needs repair",
  parent: incident.id,
  hold: "block",
};
await assert.rejects(
  report("Create", { ...repair, space: away.space }),
  /assignments/,
);
assert.equal((await report("Read")).length, 1);
const job = await report("Create", repair);
const held = await report("Read");
assert.ok(held[0].held);
assert.equal(held[0].parent, incident.id);
assert.equal(held[1].observation.identifier, "TEST");
assert.equal(held[1].entries[0].photo, undefined);
assert.equal(
  await report("Photo", { id: held[1].entries[0].id }),
  ticket.photo,
);
await assert.rejects(call("unblock", { space: repair.space }), /repair_hold/);
await assert.rejects(
  call("reserve", { ...startMonth, space: repair.space }),
  /unavailable/,
);
const done = {
  id: job.id,
  revision: held[0].entries[0].id,
  status: "Resolved",
  note: "Checked new sign",
  hold: "release",
};
await assert.rejects(report("Update", done), /Verify/);
await db.exec("set demo.actor='00000000-0000-0000-0000-000000000002'");
assert.equal(
  await report("Photo", { id: held[1].entries[0].id }),
  ticket.photo,
);
await report("Update", { ...done, verified: "on" });
await db.exec("set demo.actor='00000000-0000-0000-0000-000000000001'");
await assert.rejects(report("Update", { ...done, verified: "on" }), /changed/);
assert.equal((await report("Read"))[0].entries.length, 2);
assert.equal(
  (await read()).spaces.find((s) => s.id === repair.space).blocked,
  null,
);
const snapshot = async () =>
  (await db.query("select lot_performance('performance') as data")).rows[0]
    .data;
const performanceData = await snapshot();
const spaceMove = performanceData.moves.find((m) => m.rental === a.rental);
assert.ok(spaceMove && spaceMove.previous !== 5);
assert.equal(performanceData.receiptSpaces[pay.record], spaceMove.previous);
const placement=(await read()).timeline.find(x=>x.action==="move"&&x.rental===spaceMove.rental);
assert.equal(placement.space,spaceMove.previous);
assert.deepEqual(Object.keys(placement).sort(),["action","at","rental","space"]);

assert.equal(performanceData.payments.length, (await read()).payments.length);
const activityLog = async (query = {}) =>
  (
    await db.query("select team_activity('teamActivity',$1) as data", [
      JSON.stringify({ from: today, to: today, ...query }),
    ])
  ).rows[0].data;
const sam = {
  id: "00000000-0000-0000-0000-000000000002",
  name: "Sam Demo",
  role: "manager",
  version: 1,
  reason: "Shift supervisor",
};
await assert.rejects(
  call("employee", { ...sam, id: (await read()).me }),
  /own access/,
);
await assert.rejects(call("employee", { ...sam, reason: "" }), /reason/);
await db.exec(staff);
await db.exec("update employees set role='staff' where id=auth.uid()");
await assert.rejects(call("employee", sam), /Admin/);
await assert.rejects(activityLog(), /Supervisor/);
await snapshot();
await assert.rejects(
  call("refund", { original: pay.record, amount: 1, reason: "test" }),
  /manager/,
);
await assert.rejects(
  call("correction", { original: pay.record, amount: 1, reason: "test" }),
  /manager/,
);
await assert.rejects(call("closeDay", await countInput()), /Already closed/);
await db.exec(admin);
const newStaff = {
  id: "00000000-0000-0000-0000-000000000003",
  name: "Training employee",
  version: 0,
  role: "staff",
  reason: "Training access",
};
await assert.rejects(call("employee", newStaff), /Invite/);
await db.query("insert into auth.users(id) values ($1)", [newStaff.id]);
await db.exec("set demo.actor='00000000-0000-0000-0000-000000000003'");
await assert.rejects(read(), /Employee access/);
await db.exec(admin);
await call("employee", newStaff);
await db.exec("set demo.actor='00000000-0000-0000-0000-000000000003'");
assert.equal((await read()).me, newStaff.id);
await db.exec(admin);
await call("employee", sam);
await assert.rejects(call("employee", sam), /changed/);
const accessEvents = await activityLog({
  category: "Access",
  employee: sam.id,
});
assert.equal(accessEvents.rows[0].reason, sam.reason);
assert.match(accessEvents.rows[0].summary, /staff.*manager/);
assert.ok(!(await read()).activity.some((e) => e.action === "employee"));
await db.exec(staff);
await snapshot();
await inspect("Read");
await report("Read");
assert.equal((await activityLog({ category: "Access" })).total, 0);
assert.ok((await activityLog({ category: "Lot" })).total > 0);
await assert.rejects(call("layout", { space: 1 }), /Admin/);
await assert.rejects(call("employee", { ...sam, role: "admin" }), /Admin/);
await call("refund", {
  original: pay.record,
  amount: 1,
  reason: "Authorized refund",
});
await call("correction", {
  original: pay.record,
  amount: 1,
  reason: "Authorized correction",
});
await assert.rejects(
  call("refund", { original: pay.record, amount: 1 }),
  /reason/,
);
await db.exec(admin);
await call("employee", { ...sam, version: 2, role: "disabled" });
await db.exec(staff);
await assert.rejects(read(), /Employee access/);
await assert.rejects(activityLog(), /Supervisor/);
await db.exec(admin);
await call("employee", { ...sam, version: 3, role: "staff" });
assert.equal((await read()).employees.find((e) => e.id === sam.id).version, 4);
await assert.rejects(
  call("deleteEmployee", { ...sam, version: 4, confirm: sam.id }),
  /Disable access/,
);
await call("deleteEmployee", { ...newStaff, version: 1, confirm: newStaff.id, reason: "Duplicate" });
const deletedLog = await activityLog({ category: "Access", employee: newStaff.id });
assert.match(deletedLog.rows[0].summary, /Training employee.*deleted/);
assert.equal(deletedLog.rows[0].reason, "Duplicate");
{
 // Extra charges: what each is for, paid with parking, removed only with a reason.
 await db.exec(staff);
 const id=(await call("reserve",{space:3,name:"Charge test",plate:"CHG1",price:60,terms:"advance",arrival:new Date("2036-03-01T15:00:00Z"),departure:new Date("2036-03-03T15:00:00Z")})).rental;
 const get=async()=>(await read()).rentals.find(x=>x.id===id);
 const charge=async(extra={})=>call("charge",{rental:id,revision:(await get()).revision,month:1,amount:25,description:"Trailer wash",...extra});
 assert.deepEqual((await get()).charges,[]);
 await assert.rejects(charge({description:"   "}),/what the charge is for/);
 await assert.rejects(charge({description:"x".repeat(101)}),/100 characters/);
 await assert.rejects(charge({amount:0}),/\$0\.01/);
 await assert.rejects(charge({amount:10000.01}),/\$0\.01/);
 await assert.rejects(charge({amount:1.005}),/\$0\.01/);
 await assert.rejects(charge({month:2}),/invoice/);
 const stale=(await get()).revision;
 const added=await charge({description:"  Trailer \n  wash "});
 assert.equal(added.charge.description,"Trailer wash");
 assert.equal(added.charge.actor,"Sam Demo");
 await assert.rejects(charge({revision:stale}),/changed/);
 await assert.rejects(call("payment",{rental:id,method:"Cash",amount:85.01}),/balance/);
 await call("payment",{rental:id,method:"Cash",amount:85});
 const remove=async(extra={})=>call("removeCharge",{rental:id,revision:(await get()).revision,original:1,reason:"Service not done",...extra});
 await assert.rejects(remove({reason:" "}),/reason/);
 await assert.rejects(remove({original:2}),/active charge/);
 await assert.rejects(remove(),/Record a refund first/);
 const receipt=(await read()).payments.find(p=>p.rental===id).id;
 await db.exec(admin);
 await call("refund",{original:receipt,amount:25,reason:"Wash refunded"});
 await db.exec(staff);
 await remove();
 await assert.rejects(remove(),/active charge/);
 const after=await get();
 assert.deepEqual(after.charges.map(x=>[x.amount,x.original,x.description,x.reason]),[[25,null,"Trailer wash",null],[-25,1,"Trailer wash","Service not done"]]);
 const log=await call("history",{rental:id});
 assert.deepEqual([log[0].action,log[0].charge.amount,log[0].reason],["removeCharge",-25,"Service not done"]);
 const first=log.find(e=>e.action==="charge");
 assert.deepEqual([first.charge.amount,first.charge.description,first.reason,first.actor],[25,"Trailer wash","Trailer wash","Sam Demo"]);
 // Shortening a stay counts charges against payments received.
 await charge({amount:40,description:"Jump start"});
 await call("payment",{rental:id,method:"Zelle",amount:40});
 const base={rental:id,customer:after.customer,vehicle:after.vehicle,terms:"advance",notes:"",ratePlan:"fixed"};
 await assert.rejects(call("details",{...base,revision:(await get()).revision,price:59,reason:"Lower price"}),/below payments/);
 await call("details",{...base,revision:(await get()).revision,price:60,reason:"Rate review"});
 // Customer links show active charges only, without staff details.
 await charge({amount:12.5,description:"Air for tires"});
 await call("removeCharge",{rental:id,revision:(await get()).revision,original:4,reason:"Entered twice"});
 const link=await call("shareLink",{rental:id,kind:"Invoice"});
 await db.exec("set role anon");
 const opened=await shared(link.token);
 await db.exec("reset role");
 assert.deepEqual(opened.rentals[0].charges.map(x=>[x.id,x.month,x.amount,x.description]),[[3,1,40,"Jump start"]]);
 assert.equal(opened.rentals[0].charges[0].actor,undefined);
 assert.equal(opened.rentals[0].charges[0].employee,undefined);
 // Monthly agreements take charges on one invoice period.
 const monthly=await saved(agreement);
 const third=monthly.months.length>=3?3:monthly.months.length;
 const paidThird=(await read()).payments.filter(p=>p.rental===agreement&&(p.billing_month||1)===third).reduce((s,p)=>s+Math.round(p.amount*100),0)/100;
 const owed=Math.round((monthly.months[third-1].amount-paidThird)*100)/100;
 await call("charge",{rental:agreement,revision:monthly.revision,month:third,amount:10,description:"Pressure wash"});
 await assert.rejects(call("payment",{rental:agreement,billingMonth:third,amount:owed+10.01,method:"Cash"}),/monthly invoice balance/);
 await call("payment",{rental:agreement,billingMonth:third,amount:owed+10,method:"Cash"});
 await db.exec(admin);
 await db.exec("set role authenticated");
 await assert.rejects(db.query("select gt_internal.charge_total('[]')"),/permission denied/);
 await db.exec("reset role");
}
await db.exec("update employees set role='disabled' where id=auth.uid()");
await assert.rejects(snapshot(), /Employee access/);
await assert.rejects(report("Read"), /Employee access/);
await assert.rejects(
  report("Photo", { id: held[1].entries[0].id }),
  /Employee access/,
);
await assert.rejects(inspect("Read"), /Employee access/);
await assert.rejects(history(before.id), /Employee access required/);
await assert.rejects(
  call("handover", { note: "Forbidden" }),
  /Employee access/,
);
await assert.rejects(call("discount",{rental:agreement,amount:5,month:1,reason:"Forbidden"}),/Employee access/);
await assert.rejects(db.query("select gt_internal.lot_timeline()"),/Employee access/);
console.log("Database checks passed");
await db.close();
