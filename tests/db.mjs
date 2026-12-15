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
])
  await db.exec(readFileSync(f, "utf8"));
const call = async (op, p = {}) =>
  (await db.query("select parking($1,$2) as result", [op, JSON.stringify(p)]))
    .rows[0].result;
const read = () => call("read");
assert.deepEqual(
  (await read()).spaces.map((x) => x.id),
  Array.from({ length: 130 }, (_, i) => i + 1),
);
const originalLot = await read();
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
await call("checkout", { rental: walk.rental });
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
console.log("Database checks passed");
await db.close();
