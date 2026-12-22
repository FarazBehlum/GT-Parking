import { fictionalUrl } from "./fictional.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: process.env.BROWSER || "msedge",
});
try {
  const result = await fetch(fictionalUrl + "/book/api", { method: "POST" });
  assert.equal(result.status, 503);
  for (const width of [1366, 390]) {
    const page = await browser.newPage({
      viewport: { width, height: 900 },
      hasTouch: width < 500,
    });
    page.setDefaultTimeout(9000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("request", (req) => {
      if (req.url().includes("/book/api") || req.url().includes("square.link"))
        errors.push("Preview attempted checkout");
    });
    await page.goto(fictionalUrl + "/book/preview", { timeout: 90000 });
    const button = (name) => page.getByRole("button", { name });
    await button(/Daily/).waitFor();
    const summary = page.getByLabel("Booking summary");
    const fits = async () =>
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      );
    await fits();
    assert.match(await summary.innerText(), /\$30.00/);
    await button(/Weekly/).click();
    await page.getByLabel("Weeks").selectOption("2");
    assert.match(await summary.innerText(), /\$420.00/);
    await button(/Monthly/).click();
    await page.getByLabel("Arrival").fill("2035-01-31");
    assert.equal(
      await page.getByLabel("Park through").inputValue(),
      "Feb 27, 2035",
    );
    assert.match(await summary.innerText(), /\$750.00/);
    if (process.env.BOOK_SHOTS)
      await page.screenshot({
        path: "booking-" + width + ".png",
        fullPage: true,
      });
    await button(/Check availability/).click();
    await page.getByLabel("Full name").waitFor();
    await fits();
    assert.equal(await page.getByLabel("Full name").isEditable(), false);
    await page.getByRole("checkbox").check();
    await button(/Preview checkout/).press("Enter");
    await button(/Simulate payment/).click();
    await page.getByText(/DEMO-042/).waitFor();
    await fits();
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log(
    "Desktop and mobile preview, weekly, month end, simulated payment, no network checkout and disabled API passed",
  );
} finally {
  await browser.close();
}
