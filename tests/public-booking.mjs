// Manual check of the open public booking page. Reads availability only.
// Every other booking request is blocked, so it never holds a space or pays.
import assert from "node:assert/strict";
import { chromium } from "playwright";

const site = "https://book.gttruckparking.com/";
const browser = await chromium.launch({
  channel: process.env.BROWSER || "msedge",
});
try {
  await Promise.all(
    [390, 1366].map(async (width) => {
      const page = await browser.newPage({
        viewport: { width, height: 844 },
        timezoneId: "America/New_York",
      });
      const errors = [];
      const operations = [];
      page.on("pageerror", (e) => errors.push(e.message));
      page.on("response", (r) => {
        if (r.status() >= 400) errors.push(r.status() + " " + r.url());
      });
      await page.route("**/*", (route) => {
        const request = route.request();
        if (request.method() === "GET") return route.continue();
        let op;
        try {
          op = JSON.parse(request.postData()).op;
        } catch {}
        operations.push(op);
        return op === "availability" ? route.continue() : route.abort();
      });
      await page.goto(site);
      assert.equal(page.url(), site + "book");
      await page
        .getByRole("heading", { name: "When are you parking?" })
        .waitFor();
      const start = Date.parse(
        (await page.locator('input[type="date"]').first().inputValue()) +
          "T12:00:00Z",
      );
      const future = (n) =>
        new Date(start + n * 86400000).toISOString().slice(0, 10);
      await page.locator('input[type="date"]').nth(0).fill(future(30));
      await page.locator('input[type="date"]').nth(1).fill(future(31));
      const next = page.locator("button.bookNext");
      assert.match(
        await page.getByLabel("Booking summary").innerText(),
        /Total due\s+\$53\.(50|63)/i,
      );
      assert((await next.boundingBox()).height >= 44);
      await next.click();
      await page.getByRole("heading", { name: /checking in/ }).waitFor();
      await page.getByText(/Space available/).waitFor();
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      );
      if (process.env.SHOTS)
        await page.screenshot({ path: `${process.env.SHOTS}/b${width}.png` });
      assert.deepEqual(operations, ["availability"]);
      assert.deepEqual(errors, []);
      console.log(width + "px passed. Availability only, nothing held.");
    }),
  );
} finally {
  await browser.close();
}
