import { fictionalUrl } from "./fictional.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
// Use the isolated demo on port 3002.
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
const field = (name) => page.getByLabel(name, { exact: true });
const title = "Bent sign " + Date.now();
page.setDefaultTimeout(15000);
try {
  await page.goto(fictionalUrl, { timeout: 90000 });
  await button("Maintenance").click({ timeout: 60000 });
  await button("Report incident").click();
  await page.getByRole("combobox", { name: "Location" }).selectOption("2");
  await field("Title").fill(title);
  await field("Description").fill("Sign damaged");
  await field("Urgent follow-up").check();
  await field("Optional photo").setInputFiles({
    name: "sample.png",
    mimeType: "image/png",
    buffer: await page.screenshot(),
  });
  await fits();
  await button("Save report").click();
  await button("View photo").click();
  await page.getByRole("img", { name: /Attachment for report/ }).waitFor();
  await button("Create linked repair").click();
  await field("Title").fill("Replace sign");
  await field("Description").fill("Replace bent sign");
  await field("Block space 2 for this repair").check();
  await button("Save report").click();
  await page.getByText(/Space 2 is blocked until/).waitFor();
  await fits();
  await button("Parking map").click();
  await page
    .getByRole("button", { name: /Space 2 Blocked/i })
    .first()
    .click();
  await page.getByRole("button", { name: /Review repair/ }).click();
  await page.getByRole("combobox", { name: "Status" }).selectOption("Resolved");
  await field("Resolution").fill("Checked repaired sign");
  await button("Resolve and reopen space").click();
  assert.equal(
    await page
      .locator("[name=verified]")
      .evaluate((e) => e.validity.valueMissing),
    true,
  );
  await page.locator("[name=verified]").check();
  await button("Resolve and reopen space").click();
  await page.getByText(/Repair verified, space reopened/).waitFor();
  await page.setViewportSize({ width: 1366, height: 800 });
  await button("All reports").click();
  await field("Find a report").fill(title);
  await page.getByText(title, { exact: false }).first().waitFor();
  await fits();
  await button("Parking map").click();
  await page
    .getByRole("button", { name: /Space 2 Available/i })
    .first()
    .waitFor();
  console.log(
    "Incident photo, linked repair, verified reopening and map passed",
  );
} finally {
  await browser.close();
}
