import { fictionalUrl } from "./fictional.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: process.env.BROWSER || "msedge",
});
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(20000);
  const dialog = page.getByRole("dialog");
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).first().click();
  await page.goto(fictionalUrl, { timeout: 90000 });
  await page.getByText("Fictional demo").waitFor({ timeout: 60000 });
  await click("Customers");
  const prefix = "Sample " + Date.now();
  async function create(name) {
    await click("Add customer");
    await dialog.locator('[name="name"]').fill(prefix + name);
    await dialog
      .locator("form button[type=submit], form button:not([type])")
      .last()
      .click();
    await dialog.getByText("Merge duplicate").waitFor();
  }
  await create(" one");
  const api = async (op, p = {}) => {
    const result = await (
      await page.request.post(fictionalUrl + "/api/demo", { data: { op, p } })
    ).json();
    if (result.error) throw Error(result.error);
    return result.data;
  };
  const customer = (await api("read")).customers.find(
    (c) => c.name === prefix + " one",
  ).id;
  const reserve = (space) =>
    api("reserve", {
      customer,
      space,
      plate: "T" + space,
      price: 90,
      terms: "advance",
      arrival: new Date(Date.now() + 3600000),
      departure: new Date(Date.now() + 7200000),
    });
  await reserve(2);
  await reserve(5);

  await click("Close");
  await create(" two");
  await click("Merge duplicate");
  await dialog.getByRole("searchbox").fill(prefix + " one");
  await dialog.locator(".mergeOption").first().click();
  await click("Preview merge");
  await dialog.getByText("After merge", { exact: false }).waitFor();
  await page.setViewportSize({ width: 375, height: 820 });
  assert.ok(await dialog.evaluate((e) => e.scrollWidth <= e.clientWidth));
  const confirm = dialog.getByLabel(/Type .* to confirm removal/);
  const label = await confirm.evaluate((e) => e.labels[0].textContent);
  await dialog.getByLabel("Reason for merge").fill("Duplicate profile");
  await confirm.fill(label.match(/\d+/)[0]);
  await click("Merge customers");
  await click("Add to company");
  await dialog.locator(".mergeOption").first().click();
  assert.equal(await dialog.locator(".mergeStay").count(), 2);
  await dialog.locator(".mergeStay input").first().check();
  await click("Preview transfer");
  const companyCode = dialog.getByLabel(/Type .* to confirm the company/);
  const text = await companyCode.evaluate((e) => e.labels[0].textContent);
  await companyCode.fill(text.match(/\d+/)[0]);
  await dialog.getByLabel("Reason for transfer").fill("Company booking");
  await click("Transfer selected stays");
  await dialog
    .getByText(prefix + " two", { exact: false })
    .first()
    .waitFor();
  const result = await api("read");
  const kept = result.customers.find((c) => c.name === prefix + " two");
  assert.equal(result.rentals.filter((r) => r.customer === kept.id).length, 1);
  console.log("Phone merge, company contact and selective transfer passed");
} finally {
  await browser.close();
}
