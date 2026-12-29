import assert from "node:assert/strict";
import { activityPages, contributions } from "../app/contributions.ts";
const events = Array.from({ length: 103 }, (_, i) => ({
  ref: String(i),
  employee: "a",
  action: i === 0 ? "walk" : "reserve",
  rental: String(i),
}));
const pages = await activityPages(
  async (offset) => ({ rows: events.slice(offset, offset + 50), total: 103 }),
  () => true,
);
assert.equal(pages.length, 103);
await assert.rejects(
  activityPages(
    async () => ({ rows: [events[0]], total: 2 }),
    () => true,
  ),
);
const [a, b] = contributions(
  {
    employees: ["a", "b"].map((id) => ({ id, name: "Sam" })),
    payments: [
      ["payment", 22],
      ["correction", -2],
      ["refund", -1],
      ["payment", 50, 1],
    ].map(([kind, amount, rental]) => ({
      kind,
      amount,
      rental,
      employee: "b",
      created: "2026-12-01",
    })),
    reportScope: { stays: [1], expenses: [7] },
  },
  [...pages, { employee: "a", action: "expense", summary: "Expense #7" }],
  "2026-12-01",
  "2026-12-01",
  (x) => x,
);
assert.equal(a.counts.get("reserve"), 101);
assert.equal(a.rows.length, 102);
assert.equal(b.rows.length, 0);
assert.equal(b.net, 19);
assert.equal(b.gross, 22);
console.log("Employee totals passed");
