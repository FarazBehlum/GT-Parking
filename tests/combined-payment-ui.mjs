import { fictionalUrl } from "./fictional.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: process.env.BROWSER || "msedge",
});
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(20000);
  const api = async (op, p = {}) => {
    const result = await (
      await page.request.post(fictionalUrl + "/api/demo", {
        data: { op, p },
        timeout: 90000,
      })
    ).json();
    if (result.error) throw Error(result.error);
    return result.data;
  };
  const d = await api("read");
  const empty = d.spaces
    .filter((s) => !s.blocked && !d.rentals.some((r) => r.space === s.id))
    .slice(0, 5);
  const name = "Fleet " + Date.now();
  const customers = [];
  for (const suffix of [" A", " B"])
    customers.push((await api("customer", { name: name + suffix })).customer);
  assert.ok(customers.every(Boolean));
  for (let i = 0; i < 5; i++)
    await api("reserve", {
      customer: customers[i < 2 ? 0 : 1],
      space: empty[i].id,
      plate: "CP" + i,
      price: 100 * (i + 1),
      terms: "advance",
      arrival: new Date(Date.now() + 3600000),
      departure: new Date(Date.now() + 7200000),
    });
  await page.goto(fictionalUrl, { timeout: 90000 });
  const button = (name) =>
    page.getByRole("button", { name, exact: true }).first();
  await button("Customers").click({ timeout: 90000 });
  await page
    .locator(".accountRow")
    .filter({ hasText: name + " A" })
    .click();
  await button("Combined invoice").click();
  const dialog = page.getByRole("dialog");
  await button("Select all").click();
  await dialog.getByRole("searchbox").fill(name + " B");
  await dialog.locator(".mergeOption").first().click();
  await button("Select all").click();
  await dialog.getByLabel(/I confirmed/).check();
  await button("Preview combined invoice").click();
  await button("Record payment").click();
  await dialog.getByLabel("Payment amount").fill("150.00");
  await dialog.getByLabel("Payment method").selectOption("Cash");
  await button("Preview allocation").click();
  await dialog.getByText("$50.00 applied").waitFor();
  await page.setViewportSize({ width: 375, height: 820 });
  assert.ok(await dialog.evaluate((e) => e.scrollWidth <= e.clientWidth));
  await button("Confirm payment of $150.00").click();
  await dialog.getByText(/Recorded .*Remaining balance/).waitFor();
  await button("Back to combined invoices").click();
  await dialog.locator("summary").filter({ hasText: "Saved invoices" }).click();
  await dialog.locator(".mergeOption").first().click();
  await dialog.getByText("Balance due $1,350.00").waitFor();
  await dialog.getByLabel("Payment method").selectOption("Zelle");
  await button("Preview allocation").click();
  await button("Confirm payment of $1,350.00").click();
  await dialog.getByText("Balance due $0.00").waitFor();
  console.log(
    "Five trucks across two profiles, proportional partial payment, saved invoice recovery, phone and full settlement passed",
  );
} finally {
  await browser.close();
}
