import { fictionalUrl } from "./fictional.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: process.env.BROWSER || "msedge",
});
try {
  const result = await fetch(fictionalUrl + "/book/api", { method: "POST" });
  assert.equal(result.status, 503);
  const notify = fictionalUrl + "/book/api?webhook";
  const probe = await fetch(notify, { redirect: "error" });
  assert.equal(probe.status, 200);
  assert.deepEqual(await probe.json(), { status: "reachable" });
  assert.equal((await fetch(notify, { method: "HEAD" })).status, 200);
  assert.equal((await fetch(fictionalUrl + "/book/api")).status, 405);
  const post = (body, headers = {}, url = notify) =>
    fetch(url, { method: "POST", body, headers, redirect: "error" });
  for (const body of ["", "{}"]) {
    assert.equal((await post(body)).status, 200);
  }
  const streamPost = (body) =>
    fetch(notify, {
      method: "POST",
      body: new Blob([body]).stream(),
      duplex: "half",
    });
  assert.equal((await streamPost("")).status, 200);
  assert.equal((await streamPost("{}")).status, 200);
  assert.equal((await streamPost(" ".repeat(33))).status, 503);
  assert.equal((await streamPost('{"type":"payment.created"}')).status, 503);
  const signature = { "x-square-hmacsha256-signature": "invalid" };
  assert.equal((await post("{}", signature)).status, 503);
  for (const body of [
    '{"type":"payment.updated"}',
    '{"op":"checkout"}',
    "not json",
  ]) {
    assert.equal((await post(body)).status, 503);
    assert.equal((await post(body, signature)).status, 503);
  }
  assert.equal((await post("{}", {}, notify + "&cleanup")).status, 503);
  console.log(
    "Webhook URL reachable, checkout and unverified events still disabled",
  );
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
    // The rate is before tax. The summary lists the tax and the full total.
    assert.match(
      await summary.innerText(),
      /1 day × \$40\.00[^]*Florida sales tax \(7(\.25)?%\)\s+\$2\.(80|90)[^]*Total due\s+\$42\.(80|90)/i,
    );
    assert.equal(await button(/Weekly/).count(), 0);
    await button(/Monthly/).click();
    await page.getByLabel("Arrival").fill("2035-01-31");
    assert.equal(
      await page.getByLabel("Park through").inputValue(),
      "Feb 27, 2035",
    );
    assert.match(await summary.innerText(), /\$750\.00[^]*\$80(2\.50|4\.38)/);
    if (process.env.BOOK_SHOTS)
      await page.screenshot({
        path: "booking-" + width + ".png",
        fullPage: true,
      });
    await button(/Check availability/).click();
    await page.getByLabel("Full name").waitFor();
    await fits();
    const step = page.locator('[aria-current="step"]');
    assert.equal(await step.innerText(), "Details");
    // Phones show the dates and total before the form, and the price to pay
    // on the button.
    const box = (item) => item.boundingBox();
    if (width < 500) {
      const total = await box(summary);
      const name = await box(page.getByLabel("Full name"));
      assert(total.y >= 0 && total.y + total.height < name.y);
      assert.match(
        await button(/Preview checkout/).innerText(),
        /\$80(2\.50|4\.38)/,
      );
    }
    for (const item of await page.locator(".gtBook button:visible").all())
      assert((await box(item)).height >= 44);
    assert.equal(await page.getByLabel("Full name").isEditable(), false);
    assert.equal(await page.locator("input[name=website]").isVisible(), false);
    await page.getByText(/at least 24 hours before arrival/).waitFor();
    await page.getByText(/refunds aren’t guaranteed/).waitFor();
    await page
      .getByRole("checkbox", { name: /including Florida sales tax/ })
      .check();
    await button(/Preview checkout/).press("Enter");
    await page.getByText(/Apple Pay on supported devices/).waitFor();
    await button(/Simulate payment/).click();
    await page.getByText(/DEMO-042/).waitFor();
    await fits();
    // The number, dates and amount paid fit one phone screenshot. Customers
    // don't see the preview banner, so leave out its height.
    assert.match(await summary.innerText(), /DEMO-042[^]*Jan 31, 2035/);
    if (width < 500) {
      const paid = await box(page.getByText("Sample total"));
      const banner = await box(page.locator(".bookDemo"));
      assert(paid.y + paid.height - banner.height < 700);
    }
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log(
    "Desktop and mobile preview, no weekly plan, month end, simulated payment, no network checkout and disabled API passed",
  );
} finally {
  await browser.close();
}
