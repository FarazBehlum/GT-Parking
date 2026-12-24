import { fictionalUrl } from "./fictional.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { formatInTimeZone } from "date-fns-tz";

// Only run against the disposable fictional lot.
const post = async (op, p = {}) => {
  const response = await fetch(fictionalUrl + "/api/demo", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ op, p }),
  });
  const { data, error } = await response.json();
  if (error) throw Error(error);
  return data;
};
const date = (days) =>
  formatInTimeZone(
    new Date(Date.now() + days * 86400000),
    "America/New_York",
    "yyyy-MM-dd",
  );
mkdirSync(".local-qa", { recursive: true });
const browser = await chromium.launch({
  channel: process.env.BROWSER || "msedge",
});
try {
  for (const width of [390, 1366]) {
    const lot = await post("read");
    const space = lot.spaces.find(
      (s) => !s.blocked && !lot.rentals.some((r) => r.space === s.id),
    ).id;
    await post("reserve", {
      name: "Jordan Example",
      plate: "BLOCK-" + width,
      space,
      arrivalDate: date(4),
      departureDate: date(6),
      terms: "advance",
      ratePlan: "standard",
      price: 60,
    });
    const page = await browser.newPage({ viewport: { width, height: 844 } });
    page.setDefaultTimeout(25000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const dialog = page.getByRole("dialog");
    const fits = async () =>
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
    const open = async () => {
      const spot = page
        .getByRole("button", { name: new RegExp(`^Space ${space} `) })
        .first();
      await spot.focus();
      await page.keyboard.press("Enter");
      await dialog.waitFor();
    };
    await page.goto(fictionalUrl);
    await open();
    const block = dialog.getByRole("button", { name: "Block space" });
    assert((await block.boundingBox()).height >= 44);
    await block.click();
    await dialog.getByText(/reopen it before then/).waitFor();
    await page.screenshot({ path: `.local-qa/block-form-${width}.png` });
    await fits();
    await dialog.locator("[name=reason]").fill("Front desk");
    await dialog
      .locator("form button[type=submit], form button:not([type])")
      .last()
      .click();
    await dialog.waitFor({ state: "hidden" }).catch(() => {});
    assert.equal(
      (await post("read")).spaces.find((s) => s.id === space).blocked,
      "Front desk",
    );
    await page.goto(fictionalUrl);
    await open();
    await dialog.getByText(/Reopen this space before then/).waitFor();
    await page.screenshot({ path: `.local-qa/block-space-${width}.png` });
    await fits();
    await dialog.getByRole("button", { name: "Reopen space" }).click();
    assert.deepEqual(errors, []);
    await page.close();
    console.log(width + "px blocking a space reserved later passed");
  }
} finally {
  await browser.close();
}
