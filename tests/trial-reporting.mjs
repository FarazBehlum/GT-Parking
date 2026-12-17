import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import configure from "../tools/trial-reporting.cjs";
const db = new PGlite();
try {
  const migrations = readFileSync("tests/db.mjs", "utf8")
    .split("const call =")[0]
    .matchAll(/"([^"]+\.sql)"/g);
  for (const [, file] of migrations) await db.exec(readFileSync(file, "utf8"));
  const before = (await db.query("select parking('read','{}') as data")).rows[0]
    .data;
  const pay = before.payments[0],
    stay = pay.rental;
  const initial = before.rentals.filter((r) => r.id !== stay).map((r) => r.id);
  const exec = configure(initial);
  const call = (op, p = {}) =>
    exec(db, op === "performance" ? "lot_performance" : "parking", op, p);
  const read = () => call("read"),
    report = () => call("performance");
  const one = await report();
  assert.deepEqual(
    one.rentals.map((r) => r.id),
    [stay],
  );
  assert.deepEqual(
    one.payments.map((p) => p.id),
    [pay.id],
  );
  const decision = (test, version) =>
    call("reportingDecision", { kind: "stay", id: stay, test, version });
  await decision(1, 0);
  assert.equal((await report()).payments.length, 0);
  await assert.rejects(decision(0, 0), /Refresh/);
  await decision(0, 1);
  assert.deepEqual((await read()).payments, before.payments);
  assert.deepEqual((await read()).rentals, before.rentals);
  const day = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
  }).format(new Date(pay.created));
  const entry = {
    day,
    lastReceipt: pay.id,
    Cash: 0,
    Zelle: 0,
    Square: 0,
    [pay.method]: pay.amount,
    scopeVersion: 2,
  };
  await assert.rejects(
    call("closeDay", { ...entry, scopeVersion: 1 }),
    /Refresh/,
  );
  await call("closeDay", entry);
  const close = (await read()).closes.at(0);
  assert.equal(close.expected[pay.method], pay.amount);
  assert.equal(
    Object.values(close.expected).reduce((x, y) => x + y, 0),
    pay.amount,
  );
  await assert.rejects(decision(1, 2), /closed day/);
  await call("reserve", {
    space: 2,
    price: 75,
    terms: "departure",
    name: "Fictional trial test",
    arrival: new Date(Date.now() + 3600000).toISOString(),
    departure: new Date(Date.now() + 7200000).toISOString(),
  });
  assert.equal((await report()).rentals.length, 2);
  const copy = await PGlite.create({
    loadDataDir: await db.dumpDataDir("gzip"),
  });
  try {
    await copy.exec("set demo.actor='00000000-0000-0000-0000-000000000001'");
    const after = await exec(copy, "parking", "read", {});
    assert.equal(after.reportScope.version, 2);
    assert.deepEqual(after.payments, before.payments);
  } finally {
    await copy.close();
  }
  console.log(
    "Trial reports, reversibility, stale requests, filtered close, new stays and recovery passed",
  );
} finally {
  await db.close();
}
