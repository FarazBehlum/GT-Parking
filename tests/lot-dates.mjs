import { fictionalUrl } from "./fictional.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
const browser = await chromium.launch({
  channel: process.env.BROWSER || "msedge",
});
const zone = "America/New_York";
const today = formatInTimeZone(new Date(), zone, "yyyy-MM-dd");
const date = (n) =>
  new Date(Date.parse(today + "T12:00Z") + 86400000 * n)
    .toISOString()
    .slice(0, 10);
const at = (n, h = "12") =>
  fromZonedTime(date(n) + "T" + h + ":00", zone).toISOString();
try {
  const p = await browser.newPage({
    viewport: { width: 1440, height: 930 },
    timezoneId: "Asia/Tokyo",
  });
  const errors = [],
    writes = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.setDefaultTimeout(18000);
  await p.route("**/api/demo", async (route) => {
    const op = route.request().postDataJSON().op;
    if (op !== "read") {
      writes.push(op);
      return route.abort();
    }
    const response = await route.fetch();
    const json = await response.json();
    const d = json.data;
    assert.ok(Array.isArray(d.timeline));
    d.timeline = [
      { action: "move", rental: 1, space: 1, at: at(-1) },
      { action: "block", space: "4", at: at(-3) },
      { action: "unblock", space: 4, at: at(-1) },
    ];
    for (const s of d.spaces) s.blocked = s.id === 10 ? "Repair" : null;
    const rental = (id, space, start, finish, state, props = {}) => ({
      ...d.rentals[0],
      id,
      space,
      arrival: at(start),
      checked_in: state === "active" || state === "closed" ? at(start) : null,
      departure: finish == null ? null : at(finish + 1, "00"),
      departure_date: finish == null ? null : date(finish),
      state,
      checked_out: null,
      lease_type: null,
      no_show: false,
      rate_plan: "standard",
      monthly_start: null,
      ...props,
    });
    d.payments = [];
    d.rentals = [
      rental(1, 2, -3, 1, "active"),
      rental(2, 3, 1, 2, "reserved"),
      rental(3, 5, 0, 1, "reserved", { lease_type: "term" }),
      rental(4, 6, 1, 1, "cancelled", { no_show: true }),
      rental(5, 7, -1, null, "active"),
      rental(6, 8, -2, 0, "active", { rate_plan: "monthly" }),
      rental(7, 9, -4, -2, "closed", { checked_out: at(-2) }),
      rental(8, 11, -2, -1, "active"),
      rental(9, 12, -2, -1, "closed", { checked_out: at(-1, "08") }),
      rental(10, 12, -1, -1, "closed", { checked_out: at(-1, "18") }),
    ];
    await route.fulfill({ response, json });
  });
  await p.goto(fictionalUrl, { timeout: 90000 });
  const button = (name) => p.getByRole("button", { name, exact: true }).first();
  const pick = p.getByLabel("Lot date", { exact: true });
  const bay = (n) => p.locator('.bay[aria-label^="Space ' + n + ' "]');
  const check = async (n, status) =>
    assert.equal(
      await bay(n).getAttribute("aria-label"),
      "Space " + n + " " + status,
    );
  await button("Live").waitFor();
  assert.equal(await button("Live").getAttribute("aria-pressed"), "true");
  assert.equal(await pick.inputValue(), "");
  assert.equal(await p.locator(".lotWeek").count(), 0);
  const sameRow = async () => {
    const status = await p.getByLabel("Filter by parking status").boundingBox();
    const field = await pick.boundingBox();
    assert.ok(
      Math.abs(status.y - field.y) < 2 && status.x + status.width <= field.x,
    );
    assert.ok(field.height >= 44);
  };
  await sameRow();
  await pick.fill(date(-1));
  await check(1, "Daily / weekly");
  await check(2, "Daily / weekly");
  await check(3, "Unknown");
  await check(4, "Blocked");
  await bay(12).click();
  assert.equal(await p.locator("dialog.dateSpace section").count(), 2);
  await p.keyboard.press("Escape");
  await pick.fill(date(-2));
  await check(1, "Daily / weekly");
  await check(2, "Unknown");
  await check(9, "Daily / weekly");
  await pick.fill(today);
  await check(8, "Monthly");
  await pick.fill(date(1));
  await check(2, "Daily / weekly");
  await check(3, "Reserved");
  await check(5, "Leased");
  await check(6, "Available");
  await check(7, "Daily / weekly");
  await check(8, "Renewal uncertain");
  await check(10, "Blocked");
  await check(11, "Daily / weekly");
  if (process.env.LOT_SHOT) await p.screenshot({ path: process.env.LOT_SHOT });
  await pick.fill(date(2));
  assert.equal(await pick.inputValue(), date(2));
  await check(2, "Available");
  await check(3, "Reserved");
  await check(5, "Available");
  await p.setViewportSize({ width: 390, height: 844 });
  await sameRow();
  await button("List").click();
  await p.getByLabel("Filter by parking status").selectOption("1");
  assert.equal(await p.locator(".spaces button").count(), 1);
  await p.locator(".spaces button").first().press("Enter");
  assert.equal(await p.locator("dialog.dateSpace button").count(), 1);
  await button("Close space details").click();
  await button("Live").click();
  assert.equal(await p.locator(".spaces button").count(), 130);
  await button("Map").click();
  await button("Expand map").click();
  await sameRow();
  await pick.fill(date(6));
  assert.equal(await pick.inputValue(), date(6));
  await p.keyboard.press("Escape");
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  assert.deepEqual(errors, []);
  assert.deepEqual(writes, []);
  console.log(
    "Live map, Eastern date navigation, moves, leases, holds, compact date controls, filters and read-only phone list passed",
  );
} finally {
  await browser.close();
}
