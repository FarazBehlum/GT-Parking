import { fictionalUrl } from "./fictional.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { formatInTimeZone } from "date-fns-tz";

// Only run against the disposable fictional lot.
const browser = await chromium.launch({
  channel: process.env.BROWSER || "msedge",
});
const date = (days) =>
  formatInTimeZone(
    new Date(Date.now() + days * 86400000),
    "America/New_York",
    "yyyy-MM-dd",
  );
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
try {
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/api/demo", async (route) => {
    if (route.request().postDataJSON()?.op !== "read") return route.continue();
    const response = await route.fetch({ timeout: 60000 });
    const { data } = await response.json();
    data.employees.find((e) => e.id === data.me).role = "manager";
    await route.fulfill({ json: { data } });
  });
  const dialog = page.getByRole("dialog");
  const button = (name, root = dialog) =>
    root.getByRole("button", { name, exact: true }).first();
  const shows = (text) => dialog.getByText(text).first().waitFor();
  const submit = () =>
    dialog
      .locator("form button[type=submit], form button:not([type])")
      .last()
      .click();
  const layout = async (label) => {
    assert(
      await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      label + " fits the phone",
    );
    const box = await dialog.getByLabel(/Rate per day/).boundingBox();
    assert(box.height >= 43.5, label + " rate field is easy to touch");
    if (process.env.SHOTS) {
      await dialog.getByLabel(/Rate per day/).scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${process.env.SHOTS}/${label}.png` });
    }
  };
  const openSpace = async () => {
    await page
      .getByRole("button", { name: /^Space \d+ Available$/ })
      .first()
      .press("Enter", { timeout: 60000 });
    await button("Walk-in check-in").waitFor();
  };
  await page.goto(fictionalUrl, { timeout: 90000 });

  // Walk-in, using the keyboard to reach the rate from the plan.
  await openSpace();
  await button("Walk-in check-in").click();
  const plan = dialog.getByLabel("Rate plan");
  assert.equal(await plan.inputValue(), "standard");
  await dialog.getByLabel("Name *", { exact: true }).fill("Demand example");
  await dialog.getByLabel("Truck plate", { exact: true }).fill("DEMAND1");
  await dialog.getByLabel(/^Departure date/).fill(date(3));
  await shows("3 days × $30.00");
  await plan.selectOption("custom");
  await plan.focus();
  await page.keyboard.press("Tab");
  await page.keyboard.type("45.55");
  await shows("3 days × $45.55");
  await shows("$136.65");
  await layout("walk-in");

  // An unfinished entry comes back after a reload.
  await page.waitForTimeout(600);
  await page.reload();
  await shows("Restored what you entered");
  await shows("3 days × $45.55");
  assert.equal(await dialog.getByLabel(/Rate per day/).inputValue(), "45.55");
  await submit();
  await shows("3 × $45.55 daily");

  // Longer stays use the stay's own rate.
  await button("Edit dates").click();
  await dialog.getByLabel("Departure date").fill(date(5));
  await shows("5 days × $45.55");
  await shows("2 days · +$91.10");
  await shows("$227.75");
  await button("Save dates").click();
  await shows("5 × $45.55 daily");

  // Changing the rate later needs a reason.
  await button("Edit reservation").click();
  await dialog.getByLabel("Agreed rate").selectOption("custom");
  await dialog.getByLabel(/Rate per day/).fill("50");
  await shows("5 × $50.00");
  await layout("edit");
  await dialog.getByLabel(/Reason for rate change/).fill("Agreed by phone");
  await submit();
  await shows("5 × $50.00 daily");
  await page.keyboard.press("Escape");

  // Backdated check-in.
  await openSpace();
  await button("Backdated check-in").click();
  await dialog.getByLabel(/^Name \*/).fill("Prior demand example");
  await dialog.getByLabel("Truck plate").fill("DEMAND2");
  await dialog.getByLabel(/Original check-in/).fill(date(-2) + "T00:01");
  await dialog.getByLabel("Parking rate *").selectOption("custom");
  await dialog.getByLabel(/Rate per day/).fill("42.50");
  await shows("3 billable days");
  await layout("backdated");
  assert.match(await dialog.locator(".priorReview").innerText(), /\$127\.50/);
  await dialog.getByLabel(/Reason for backdating/).fill("Already parked");
  await dialog.locator('[name="confirmPrior"]').check();
  await button("Confirm backdated check-in").click();
  await shows("3 × $42.50 daily");
  await page.keyboard.press("Escape");

  // Every space in a group booking.
  await page.setViewportSize({ width: 1366, height: 870 });
  await button("Customers", page).click();
  await page.getByLabel("Account filter").selectOption("company");
  await button("Add customer", page).click();
  await dialog.locator('[name="name"]').fill("Demand Fleet " + Date.now());
  await dialog.locator('[name="company"]').check();
  await submit();
  await button("Group reservation").click();
  await page.setViewportSize({ width: 390, height: 844 });
  await dialog.locator('[name="bookingName"]').fill("Booking Contact");
  await dialog.getByLabel("Departure", { exact: true }).fill(date(2));
  const grid = dialog.locator(".groupGrid button");
  await grid.first().waitFor();
  const spaces = (await grid.allTextContents()).slice(-2);
  for (const n of spaces) await button(n, dialog.locator(".groupGrid")).click();
  await dialog.getByLabel("Rate per space").selectOption("custom");
  await dialog.getByLabel(/Rate per day/).fill("45");
  await shows("$180.00 total");
  await layout("group");
  await button("Reserve 2 spaces").click();
  await shows("2 reservations saved");
  await dialog.locator(".row").first().click();
  await shows("2 × $45.00 daily");
  assert.deepEqual(errors, []);
  console.log("Custom daily rate phone, keyboard and restore checks passed");
} catch (e) {
  console.error((await page.locator("body").innerText()).slice(-900));
  throw e;
} finally {
  await browser.close();
}
