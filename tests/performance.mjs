import { fictionalUrl } from "./fictional.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { formatInTimeZone } from "date-fns-tz";

const browser = await chromium.launch({
  channel: process.env.BROWSER || "msedge",
});
const p = await browser.newPage({ viewport: { width: 1366, height: 850 } });
p.setDefaultTimeout(20000);
const url = fictionalUrl;
const button = (name) => p.getByRole("button", { name, exact: true }).first();
const fits = async () =>
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
const money = (n) =>
  (n / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
const read = async () => {
  const response = await p.request.post(url + "/api/demo", {
    data: { op: "read", p: {} },
  });
  return (await response.json()).data;
};
try {
  await p.goto(url, { timeout: 90000 });
  await button("Reports").click({ timeout: 60000 });
  await button("This month").click();
  const d = await read();
  const month = formatInTimeZone(new Date(), "America/New_York", "yyyy-MM");
  const receipts = d.payments
    .filter(
      (t) =>
        formatInTimeZone(t.created, "America/New_York", "yyyy-MM") === month,
    )
    .reduce((n, t) => n + Math.round(100 * t.amount), 0);
  const expenses = d.expenses
    .filter((t) => t.day.startsWith(month))
    .reduce((n, t) => n + Math.round(100 * t.amount), 0);
  const stats = p.locator(".performanceStats b");
  assert.equal(await stats.nth(1).innerText(), money(receipts));
  assert.equal(await stats.nth(2).innerText(), money(receipts - expenses));
  await button("By space").click();
  assert.equal(await p.locator("button.spaceLine").count(), 130);
  await fits();
  // US daylight saving starts March 8. Two days have 47 hours here.
  const first = "2026-03-08T05:00:00Z",
    end = "2026-03-09T04:00:00Z";
  const fixture = {
    asOf: "2026-03-10T04:00:00Z",
    spaces: [{ id: 1 }, { id: 2 }],
    rentals: [
      {
        id: 1,
        state: "closed",
        space: 2,
        arrival: first,
        checked_in: first,
        checked_out: end,
        price: 30,
        terms: "departure",
      },
      {
        id: 2,
        state: "closed",
        space: 1,
        lease_type: "term",
        arrival: end,
        departure: "2026-03-30T04:00:00Z",
        checked_out: "2026-03-09T16:00:00Z",
        price: 300,
        terms: "advance",
      },
      {
        id: 3,
        state: "reserved",
        space: 2,
        arrival: end,
        price: 600,
        months: [
          { start: "2026-02-09", due: "2026-02-09", amount: 280 },
          { start: "2026-03-09", due: "2026-03-09", amount: 320 },
        ],
      },
      { id: 4, state: "cancelled", price: 100, space: 2, arrival: first },
      { id: 5, state: "active", price: null, space: 2, arrival: first },
    ],
    moves: [{ rental: 1, at: "2026-03-08T16:00:00Z", previous: 1 }],
    receiptSpaces: { 1: 1 },
    payments: [
      { id: 1, rental: 1, amount: 30, created: first, method: "Cash" },
      {
        id: 2,
        rental: 1,
        original: 1,
        amount: -5,
        created: end,
        method: "Cash",
      },
      {
        id: 3,
        rental: 3,
        billing_month: 1,
        amount: 280,
        created: "2026-02-08T19:00:00Z",
        method: "Zelle",
      },
      {
        id: 4,
        rental: 3,
        billing_month: 2,
        amount: 100,
        created: end,
        method: "Square",
        is_advance: true,
      },
      { id: 5, rental: 4, amount: 10, created: end, method: "Zelle" },
      { id: 6, rental: 5, amount: 5, created: first, method: "Cash" },
    ],
    expenses: [{ amount: 10.25, day: "2026-03-09" }],
  };
  await p.route("**/api/demo", (route) =>
    route.request().postDataJSON().op === "performance"
      ? route.fulfill({ json: { data: fixture } })
      : route.continue(),
  );
  await button("Dashboard").click();
  await button("View reports").click();
  await p.getByLabel("From", { exact: true }).fill("2026-03-08");
  await p.getByLabel("Through", { exact: true }).fill("2026-03-09");
  assert.deepEqual(await stats.allTextContents(), [
    "$650.00",
    "$140.00",
    "$129.75",
    "24.5%",
  ]);
  assert.equal(await p.locator(".usagePlot button").count(), 2);
  await p.locator(".usagePlot button").first().click();
  assert.match(
    await p.locator(".usageChart p").innerText(),
    /50.0% checked in/,
  );
  await p.setViewportSize({ width: 390, height: 844 });
  await fits();
  await button("By space").click();
  const row = p.locator("button.spaceLine").first();
  assert.deepEqual(await row.locator("span").allTextContents(), [
    "$330.00",
    "$25.00",
    "23.4%",
    "25.5%",
  ]);
  await row.click();
  await p.getByText(/11.0 checked-in hours/).waitFor();
  await fits();
  const download = p.waitForEvent("download");
  await button("Export CSV").click();
  const file = await download;
  let csv = "";
  for await (const block of await file.createReadStream()) csv += block;
  assert.match(csv, /1,330.00,25.00,23.4%,25.5%,11.00,12.00/);
  await button("Outstanding").click();
  assert.deepEqual(await stats.allTextContents(), [
    "$525.00",
    "$525.00",
    "$0.00",
    "1",
  ]);
  await fits();
  console.log(
    "Ledger reconciliation, 130 spaces, move, refund, DST, monthly renewal, lease, balances, CSV and mobile layout passed",
  );
} finally {
  await browser.close();
}
