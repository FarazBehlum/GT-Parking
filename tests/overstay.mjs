import { formatInTimeZone } from "date-fns-tz";
import { fictionalUrl } from "./fictional.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";

// Use a read-only demo snapshot with a simulated elapsed window. The database
// suite separately exercises actual checkout and the exact time boundaries.
const browser = await chromium.launch({
  channel: process.env.BROWSER || "msedge",
});
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(20000);
  const url = fictionalUrl;
  const response = await page.request.post(url + "/api/demo", {
    data: { op: "read", p: {} },
  });
  const { data } = await response.json();
  const employee = data.employees.find((e) => e.id === data.me);
  employee.role = "manager";
  const r = data.rentals.find((x) => x.state === "active" && !x.lease_type);
  Object.assign(r, {
    daily_rate: 30,
    price: 30,
    rate_plan: "standard",
    checked_in: new Date(Date.now() - 25 * 3600000).toISOString(),
    billed_days: 1,
    extra_days: 1,
    discounts: [],
  });
  data.payments = data.payments.filter((x) => x.rental !== r.id);
  let posted, backdated;
  await page.route("**/api/demo", (route) => {
    const { op, p } = route.request().postDataJSON();
    if (op === "checkout") posted = p;
    if (op === "backdate") backdated = p;
    return route.fulfill({
      json: { data: op === "read" ? data : { rental: r.id } },
    });
  });
  await page.goto(url, { timeout: 60000 });
  const dialog = page.getByRole("dialog");
  const search = page.getByLabel(
    "Search by confirmation, space, name, phone or plate",
  );
  const number = "CNF-" + String(r.id).padStart(6, "0");
  await search.fill(number);
  await page.getByText(number, { exact: false }).first().click();
  const back = dialog.getByRole("button", {
    name: "Backdated checkout",
    exact: true,
  });
  await back.click();
  const actual = dialog.getByLabel(/Actual departure/);
  const local = (hrs) =>
    formatInTimeZone(
      new Date(Date.parse(r.checked_in) + hrs * 3600000),
      "America/New_York",
      "yyyy-MM-dd'T'HH:mm",
    );
  await actual.fill(local(26));
  await dialog.getByText(/must be in the past/).waitFor();
  await actual.fill(local(24.5));
  await dialog.getByText(/Balance after checkout \$60.00/).waitFor();
  await dialog.getByLabel(/Reason for backdating/).fill("Driver left earlier");
  const confirm = dialog.getByRole("checkbox");
  await confirm.press("Space");
  await actual.fill(local(23));
  await dialog.getByText(/Balance after checkout \$30.00/).waitFor();
  assert.equal(await confirm.isChecked(), false);
  assert.ok(await dialog.evaluate((e) => e.scrollWidth <= e.clientWidth + 1));
  await confirm.press("Space");
  await dialog
    .getByRole("button", { name: "Confirm backdated checkout" })
    .click();
  await dialog.getByText("Reservation folio").waitFor();
  assert.equal(backdated.confirmExtraDays, "0");
  assert.equal(backdated.rental, r.id);
  assert.equal(backdated.reason, "Driver left earlier");
  assert.equal(backdated.confirmBackdate, "yes");
  assert.equal(backdated.lastReceipt, "0");
  assert.equal(backdated.revision, r.revision);
  assert.equal(
    formatInTimeZone(
      new Date(backdated.actualCheckout),
      "America/New_York",
      "yyyy-MM-dd'T'HH:mm",
    ),
    local(23),
  );
  console.log("Manager actual departure preview and confirmation passed");
  employee.role = "staff";
  await page.reload();
  await search.fill(number);
  await page.getByText(number, { exact: false }).first().click();
  await dialog.getByText("Reservation folio").waitFor();
  assert.equal(await back.count(), 0);
  const checkout = dialog.getByRole("button", {
    name: "Check out",
    exact: true,
  });
  await checkout.click();
  const check = dialog.getByRole("checkbox", {
    name: "Add $30.00 at checkout",
  });
  await check.waitFor();
  assert.match(await dialog.innerText(), /Balance after checkout \$60.00/);
  assert.ok(await dialog.evaluate((e) => e.scrollWidth <= e.clientWidth + 1));
  await checkout.click();
  assert.equal(posted, undefined);
  await check.press("Space");
  await checkout.click();
  await dialog.getByText("Reservation folio").waitFor();
  assert.equal(posted.confirmExtraDays, "1");
  assert.equal(posted.revision, r.revision);
  console.log(
    "Mobile overstay preview, keyboard confirmation and checkout payload passed",
  );
} finally {
  await browser.close();
}
