import { fictionalUrl } from "./fictional.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
// Run against an isolated fictional demo on port 3002.
const browser = await chromium.launch({
  channel: process.env.BROWSER || "msedge",
});
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const button = (name) => page.getByRole("button", { name, exact: true });
const fits = async () =>
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  );
page.setDefaultTimeout(15000);
try {
  await page.goto(fictionalUrl, { timeout: 90000 });
  await button("Inspections").click({ timeout: 60000 });
  await button("Start inspection").click();
  await button("Camera").click();
  const select = page.getByLabel("Jump to unchecked space");
  async function choose(status) {
    await select.selectOption(
      await select
        .locator("option")
        .filter({ hasText: status })
        .first()
        .getAttribute("value"),
    );
  }
  await choose("Checked in");
  await page.getByLabel("Temporarily away").check();
  await fits();
  await button("Save and next").click();
  await page.getByText(/Temporarily away · Saved/).waitFor();
  await choose("No current assignment");
  await page.getByLabel("Vehicle present").check();
  await page.getByLabel("Plate, unit or trailer").fill("TEST123");
  await page
    .getByLabel("Optional photo")
    .setInputFiles({
      name: "test.png",
      mimeType: "image/png",
      buffer: await page.screenshot(),
    });
  await button("Save and next").click();
  await button("Review (1)").click();
  await button("View photo").click();
  await page.getByRole("img", { name: /Inspection of space/ }).waitFor();
  await fits();
  await page.setViewportSize({ width: 1320, height: 840 });
  await page.getByLabel("Resolution").fill("Checked vehicle with office");
  await button("Resolve issue").click();
  await page.getByText("No open issues.").waitFor();
  await button("Round").click();
  await page.getByText(/Finish round ·/).click();
  await page.getByLabel("Why are spaces being skipped?").fill("Partial walk");
  await button("Finish inspection").click();
  await page.getByText(/128 skipped/).waitFor();
  await page.getByText(/Checked vehicle with office/).waitFor();
  await fits();
  console.log("Inspection capture, photo, resolution and history passed");
} finally {
  await browser.close();
}
