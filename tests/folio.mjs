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
page.setDefaultTimeout(15000);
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
  await button("Record payment", dialog).click();
  await dialog.locator("[name=advance]").selectOption("yes");
  await dialog.locator("[name=amount]").fill("10");
  await button("Split payment", dialog).click();
  await dialog.locator("[name=amount1]").fill("5");
  await dialog.locator("[name=method1]").selectOption("Wire transfer");
  await fits();
  await button("Record payment", dialog).click();
  await dialog.getByText("Balance $15.00", { exact: true }).waitFor();
  // A site payment clears the balance without asking staff to collect it.
  await button("Record payment", dialog).click();
  await dialog.locator("[name=amount]").fill("5");
  await dialog.locator("[name=method]").selectOption("Third-party site");
  await dialog.getByText("Do not collect it again", { exact: false }).waitFor();
  await dialog.getByText("Paid on the site $5.00", { exact: false }).waitFor();
  assert.equal(await dialog.getByText(/^Collect/).count(), 0);
  await fits();
  if (process.env.SHOTS)
    await page.screenshot({ path: process.env.SHOTS + "/record.png" });
  await button("Record payment", dialog).click();
  await dialog.getByText("Balance $10.00", { exact: true }).waitFor();
  await button("Close", dialog).click();
  await search.fill("");
  await button("Payments").click();
  await button("Outstanding").click();
  await page.locator(".statement").getByText(name, { exact: false }).waitFor();
  await fits();
  await page
    .locator(".statement")
    .locator("..")
    .getByRole("combobox", { name: "Customer" })
    .selectOption({ label: name });
  await button("Print statement").waitFor();
  await page.emulateMedia({ media: "print" });
  assert.match(await page.locator("body").innerText(), /Outstanding \$10\.00/);
  assert.equal(await page.locator(".statement .row:visible").count(), 1);
  assert.equal(await page.locator(".statement a:visible").count(), 0);
  assert.ok((await page.pdf({ format: "Letter" })).length > 1000);
  await page.emulateMedia({ media: "screen" });
  await button("Daily close").click();
  await fits();
  const updated = await api("read");
  for (const method of ["Cash", "Zelle", "Wire transfer", "Square"]) {
    const cents = updated.payments
      .filter(
        (x) =>
          x.method === method &&
          formatInTimeZone(x.created, "America/New_York", "yyyy-MM-dd") ===
            today,
      )
      .reduce((n, p) => n + Math.round(p.amount * 100), 0);
    await page.getByLabel("Actual " + method).fill(String(cents / 100));
  }
  await page.getByText("Paid to the site, not counted here").waitFor();
  assert.equal(await page.getByLabel("Actual Third-party site").count(), 0);
  if (process.env.SHOTS)
    await page.screenshot({
      path: process.env.SHOTS + "/close.png",
      fullPage: true,
    });
  await button("Close day").click();
  await page.getByText("Closed", { exact: true }).waitFor();
  // A site payment logged after the close leaves nothing to recount.
  await api("payment", {
    rental,
    amount: 10,
    method: "Third-party site",
    advance: "no",
  });
  await button("Refresh").click();
  await page.getByText("$15.00", { exact: true }).first().waitFor();
  await page.getByText("Closed", { exact: true }).waitFor();
  await page.setViewportSize({ width: 1366, height: 800 });
  await fits();
  console.log("Split advances, outstanding invoices and daily close passed");
} finally {
  await browser.close();
}
