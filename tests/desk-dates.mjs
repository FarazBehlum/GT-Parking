import { fictionalUrl } from "./fictional.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { formatInTimeZone } from "date-fns-tz";

// Front desk arrivals and departures for another day: stepping days, typing a
// date, returning to today, keeping the day while a stay is open, and the
// phone layout. The fictional lot has walk-ins leaving over the next two days.
const zone = "America/New_York";
const iso = (ms) => formatInTimeZone(new Date(ms), zone, "yyyy-MM-dd");
const today = iso(Date.now());
const shift = (date, by) => {
  const next = new Date(date + "T12:00:00Z");
  next.setUTCDate(next.getUTCDate() + by);
  return next.toISOString().slice(0, 10);
};
const long = (date) =>
  new Date(date + "T12:00:00Z").toLocaleDateString("en-US", {
    timeZone: "UTC",
    weekday: "long",
    month: "short",
    day: "numeric",
  });
const browser = await chromium.launch({
  channel: process.env.BROWSER || "msedge",
  headless: true,
});
try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
  });
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const btn = (name, root = page) =>
    root.getByRole("button", { name, exact: true }).first();
  const picker = page.getByLabel("Show arrivals and departures for");
  const rows = page.locator(".deskRow");
  await page.goto(fictionalUrl, { timeout: 90000 });
  await page.getByText("Fictional demo").waitFor({ timeout: 60000 });
  await btn("Front desk").click();
  await page
    .getByRole("button", { name: /^Arrivals/ })
    .first()
    .click();

  // Today is the default and keeps the work queue.
  assert.equal(await picker.inputValue(), today);
  await page.locator(".deskDay", { hasText: "Today" }).waitFor();
  assert.equal(await btn("Today").count(), 0);
  const todayCount = Number(
    await page
      .getByRole("button", { name: /^Arrivals/ })
      .locator("b")
      .innerText(),
  );
  assert.equal(await rows.count(), todayCount);

  // Step to tomorrow with the keyboard and review its departures.
  await page.getByRole("button", { name: "Next day" }).focus();
  await page.keyboard.press("Enter");
  const tomorrow = shift(today, 1);
  assert.equal(await picker.inputValue(), tomorrow);
  await btn("Today").waitFor();
  await page
    .getByRole("button", { name: /^Departures/ })
    .first()
    .click();
  await rows.first().waitFor();
  const count = await rows.count();
  assert.ok(count > 0, "Walk-ins leave tomorrow");
  assert.equal(
    Number(
      await page
        .getByRole("button", { name: /^Departures/ })
        .locator("b")
        .innerText(),
    ),
    count,
  );
  assert.equal(
    await page.locator(".deskSummary").innerText(),
    count +
      (count === 1 ? " departure" : " departures") +
      " for " +
      long(tomorrow),
  );
  const expected = formatInTimeZone(
    new Date(tomorrow + "T12:00:00"),
    "UTC",
    "MMM d, yyyy",
  );
  for (const row of await rows.all()) {
    const text = await row.innerText();
    assert.match(text, /Due out/);
    assert.ok(text.includes(expected), text);
  }

  // Opening a stay and closing it keeps the chosen day.
  const first = await rows.first().innerText();
  await rows.first().click();
  await page.locator("dialog[open]").waitFor();
  await page.keyboard.press("Escape");
  await page.locator("dialog[open]").waitFor({ state: "hidden" });
  assert.equal(await picker.inputValue(), tomorrow);
  assert.equal(await rows.first().innerText(), first);

  // A typed later date with nothing booked explains itself.
  const later = shift(today, 200);
  await picker.fill(later);
  await page
    .getByRole("button", { name: /^Arrivals/ })
    .first()
    .click();
  await page
    .getByText("No arrivals scheduled for " + long(later) + ".")
    .waitFor();
  // An earlier day reports what happened, with no scheduling wording.
  await picker.fill(shift(today, -3));
  await page
    .getByText("No arrivals on " + long(shift(today, -3)) + ".")
    .waitFor();
  await page.getByRole("button", { name: "Previous day" }).click();
  assert.equal(await picker.inputValue(), shift(today, -4));

  // Phone layout: no sideways scroll, one row of date controls, large targets.
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  const tops = await page
    .locator(".deskDate > *")
    .evaluateAll((els) =>
      els.map((el) => Math.round(el.getBoundingClientRect().top)),
    );
  assert.ok(
    Math.max(...tops) - Math.min(...tops) < 20,
    "Date controls share one row: " + tops,
  );
  for (const name of ["Previous day", "Next day", "Today"]) {
    const box = await page
      .getByRole("button", { name, exact: true })
      .boundingBox();
    assert.ok(box.width >= 44 && box.height >= 44, name + " is easy to tap");
  }
  await page.locator(".desk").screenshot({ path: ".qa/desk-date-phone.png" });

  // Back to today restores the work queue.
  await btn("Today").click();
  assert.equal(await picker.inputValue(), today);
  await page.locator(".deskDay", { hasText: "Today" }).waitFor();
  assert.equal(await rows.count(), todayCount);
  // Other lists do not show the day picker.
  await page
    .getByRole("button", { name: /^Overdue/ })
    .first()
    .click();
  assert.equal(await picker.count(), 0);
  assert.deepEqual(errors, []);
  console.log("Front desk arrivals and departures by day passed");
} finally {
  await browser.close();
}
