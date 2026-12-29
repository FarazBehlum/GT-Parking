import assert from "node:assert/strict";
import {
  trends,
  shifts,
  retention,
  outcomes,
  openIssues,
} from "../app/admin-metrics.ts";
const range = { from: "2026-01-01", to: "2026-01-31" },
  day = (x) => x;
const current = range.from,
  prior = "2025-12-01";
const visits = [
  [1, prior],
  [1, current],
  [2, current],
  [2, current],
  [3, prior],
  [4, "2026-02-01"],
].map(([customer, checked_in]) => ({
  customer,
  checked_in,
  arrival: checked_in,
}));
visits.push(
  { customer: 5, arrival: current, no_show: true, state: "cancelled" },
  { customer: 6, arrival: current, cancelled_at: current, state: "cancelled" },
  { arrival: current, state: "cancelled" },
);
const v = retention(visits, range, day);
assert.deepEqual(
  [v.active.length, v.prior, v.returning, v.repeats],
  [2, 2, 1, 2],
);
const o = outcomes(visits, range, day);
assert.deepEqual(
  [o.arrivals.length, o.missed.length, o.cancelled.length],
  [5, 1, 1],
);
const transactions = [
  [7, 22],
  [15, 30],
  [23, 50],
  [0, -5],
  [6, 5],
].map(([created, amount]) => ({
  created,
  amount,
  kind: amount > 0 ? "payment" : "refund",
}));
assert.deepEqual(
  shifts(transactions, 7, day).map((b) => b.net),
  [2200, 3000, 5000],
);
const groups = openIssues(
  [
    {
      entries: [{ assigned: "1", due: prior }, { assigned: "2" }],
      urgent: true,
    },
    { entries: [{ status: "Resolved" }] },
    { entries: [{}] },
  ],
  current,
);
assert.deepEqual(
  groups.map((g) => [g.id, g.overdue, g.urgent]),
  [
    ["1", 1, 1],
    ["", 0, 0],
  ],
);
const rows = trends(
  [
    {
      rows: [
        { action: "reserve", created: current },
        { action: "walk", created: prior },
      ],
      entries: [
        { created: current, amount: 15, kind: "payment" },
        { created: current, amount: -5, kind: "refund" },
      ],
    },
  ],
  day,
);
assert.deepEqual(rows[0], [
  "2026-01",
  { actions: 1, reservations: 1, payments: 1, net: 1000 },
]);
assert.equal(rows.length, 2);
console.log("Admin metrics passed");
