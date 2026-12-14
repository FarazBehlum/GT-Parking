import { PGlite } from "@electric-sql/pglite";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const db = new PGlite();
for (const f of [
  "demo/bootstrap.sql",
  "supabase/migrations/202612140001_lot.sql",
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
console.log("Database checks passed");
await db.close();
