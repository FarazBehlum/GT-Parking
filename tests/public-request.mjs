// Manual check of the public Netlify site. Never submits a request or a booking.
// Online booking links must use the approved customer address only.
import assert from "node:assert/strict";
import { chromium } from "playwright";

const site = "https://gttruckparking.com/";
const browser = await chromium.launch({
  channel: process.env.BROWSER || "msedge",
});
try {
  for (const width of [375, 1366]) {
    const page = await browser.newPage({
      viewport: { width, height: 820 },
      timezoneId: "America/New_York",
      serviceWorkers: "block",
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("**/*", (r) =>
      r.request().method() === "GET" ? r.continue() : r.abort(),
    );
    const home = await page.goto(site);
    assert.equal(home.status(), 200);
    assert.equal(
      await page.locator('a[href*="app.gttruckparking.com/book"]').count(),
      0,
    );
    assert.doesNotMatch(
      await page.locator("body").textContent(),
      /\bweekly\b|\$210\b/i,
    );
    assert.doesNotMatch(
      await page.locator('meta[name="description"]').getAttribute("content"),
      /\bweekly\b/i,
    );
    const online = page.locator('a[href*="book.gttruckparking.com"]');
    assert.equal(await online.count(), 5);
    for (const link of await online.all())
      assert.equal(
        await link.getAttribute("href"),
        "https://book.gttruckparking.com/book",
      );
    assert(
      await page
        .locator(".hero")
        .getByRole("link", { name: "Reserve online" })
        .isVisible(),
    );
    assert((await page.locator('a[href^="tel:"]').count()) >= 4);
    const link = page.locator('.hero a[href="#reserve"]').first();
    await link.focus();
    await page.keyboard.press("Enter");
    await page.waitForURL(site + "#reserve");
    const form = page.locator('form[name="gt-parking-reservation"]');
    assert.equal(await form.count(), 1);
    assert.equal((await form.getAttribute("method")).toUpperCase(), "POST");
    assert.equal(
      await form.locator('input[name="form-name"]').getAttribute("value"),
      "gt-parking-reservation",
    );
    const action = await form.getAttribute("action");
    assert.match(action, /^\/reservation-received(?:\.html)?$/);
    const plan = form.locator("#parking-plan");
    assert.deepEqual(await plan.locator("option").allTextContents(), [
      "Select a plan",
      "Daily / overnight",
      "Monthly",
    ]);
    const arrival = form.locator("#arrival-date");
    const start = Date.parse(
      (await arrival.getAttribute("min")) + "T12:00:00Z",
    );
    const future = (n) =>
      new Date(start + n * 86400000).toISOString().slice(0, 10);
    await plan.selectOption("Daily");
    await arrival.fill(future(40));
    await form.locator("#departure-date").fill(future(42));
    const estimate = form.locator("#reservation-estimate");
    assert.match(await estimate.innerText(), /2 nights/);
    await plan.selectOption("Monthly");
    assert.match(await estimate.innerText(), /\$750/);
    const submit = form.getByRole("button", { name: /request reservation/i });
    assert(await submit.isVisible());
    assert((await submit.boundingBox()).height >= 44);
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    );
    await page.goto(site);
    await page
      .locator(".hero")
      .getByRole("link", { name: "Reserve online" })
      .click();
    await page
      .getByRole("heading", { name: "When are you parking?" })
      .waitFor();
    assert.equal(page.url(), "https://book.gttruckparking.com/book");
    const result = await page.goto(new URL(action, site).href);
    assert.equal(result.status(), 200);
    assert.match(
      await page.locator("body").innerText(),
      /reservation request received/i,
    );
    assert.deepEqual(errors, []);
    console.log(
      width +
        "px passed. Online booking links and the request form are available. Nothing was submitted.",
    );
    await page.close();
  }
} finally {
  await browser.close();
}
