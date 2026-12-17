import { fictionalUrl } from "./fictional.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { formatInTimeZone } from "date-fns-tz";

// Use an isolated fictional demo. This exercises closing the entire day.
const url = fictionalUrl;
const browser = await chromium.launch({
  channel: process.env.BROWSER || "msedge",
});
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const button = (name, root = page) =>
  root.getByRole("button", { name, exact: true }).first();
const dialog = page.getByRole("dialog");
const api = async (op, p = {}) => {
  const response = await page.request.post(url + "/api/demo", {
    data: { op, p },
  });
  const result = await response.json();
  assert.ok(result.data, result.error);
  return result.data;
};
const today = formatInTimeZone(new Date(), "America/New_York", "yyyy-MM-dd");
const fits = async () =>
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  );
page.setDefaultTimeout(30000);
try {
  await page.goto(url, { timeout: 90000 });
  await page.getByText("Fictional demo").waitFor({ timeout: 60000 });
  const data = await api("read");
  const space = data.spaces.find(
    (s) => !s.blocked && !data.rentals.some((r) => r.space === s.id),
  ).id;
  const name = "Test folio " + Date.now();
  const { rental } = await api("walk", {
    space,
    name,
    terms: "departure",
    ratePlan: "standard",
    price: 30,
    departureDate: today,
  });
  await button("Refresh").click();
  const search = page.getByLabel(
    "Search by confirmation, space, name, phone or plate",
  );
  await search.fill("CNF-" + String(rental).padStart(6, "0"));
  await page.getByText(name, { exact: false }).first().click();

  await button("Apply Discount", dialog).click();
  await dialog.getByLabel("Discount amount").fill("10.50");
  await dialog.getByLabel("Reason for discount").fill("Approved adjustment");
  await dialog.getByText("New invoice balance $19.50").waitFor();
  await fits();
  await button("Confirm discount", dialog).click();
  await dialog.getByText("Balance $19.50", { exact: true }).waitFor();
  const snapshot = await api("read");
  assert.equal(snapshot.payments.length, data.payments.length);
  assert.equal(snapshot.rentals.find((r) => r.id === rental).price, 30);
  await button("Invoices & receipts", dialog).click();
  const download = page.waitForEvent("download");
  await button("Download PDF", dialog).click();
  const pdf = await download;
  assert.match(pdf.suggestedFilename(), /INV-/);
  if (process.env.QA_PDF) await pdf.saveAs(process.env.QA_PDF);
  await button("Close", dialog).click();
  await search.fill("CNF-" + String(rental).padStart(6, "0"));
  await page.getByText(name, { exact: false }).first().click();
  await dialog.locator(".discountPanel summary").click();
  await fits();
  await page.setViewportSize({ width: 1400, height: 850 });
  await button("Reverse discount", dialog).click();
  await dialog
    .getByLabel("Reason for reversal")
    .fill("Customer requested review");
  await button("Confirm reversal", dialog).click();
  await dialog.getByText("Balance $30.00", { exact: true }).waitFor();
  await button("Change log", dialog).click();
  await dialog
    .getByText("Approved adjustment", { exact: false })
    .first()
    .waitFor();
  console.log(
    "Mobile discount, unchanged receipts, desktop reversal and history passed",
  );
} finally {
  await browser.close();
}
