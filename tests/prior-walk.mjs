import { fictionalUrl } from "./fictional.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { formatInTimeZone } from "date-fns-tz";

// Only run against the disposable fictional lot. security.mjs checks real roles.
const browser = await chromium.launch({
  channel: process.env.BROWSER || "msedge",
});
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(25000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  let role = "staff";
  await page.route("**/api/demo", async (route) => {
    if (route.request().postDataJSON().op !== "read") return route.continue();
    const response = await route.fetch({ timeout: 60000 });
    const { data } = await response.json();
    data.employees.find((e) => e.id === data.me).role = role;
    await route.fulfill({ json: { data } });
  });
  await page.goto(fictionalUrl, { timeout: 90000 });
  const dialog = page.getByRole("dialog");
  const button = (name) => dialog.getByRole("button", { name, exact: true });
  const openSpace = async () => {
    await page
      .getByRole("button", { name: /^Space \d+ Available$/ })
      .first()
      .press("Enter", { timeout: 60000 });
    await button("Walk-in check-in").waitFor();
  };
  await openSpace();
  assert.equal(await button("Backdated check-in").count(), 0);
  await button("Close").click();
  role = "manager";
  await page.reload();
  await openSpace();
  await button("Backdated check-in").click();
  const label = (name) => dialog.getByLabel(name);
  const before = formatInTimeZone(
    new Date(Date.now() - 40 * 86400000),
    "America/New_York",
    "yyyy-MM-dd",
  );
  await label(/^Name \*/).fill("Fictional prior stay");
  await label("Truck plate").fill("DEMO-BUS");
  await label(/Original check-in/).fill(before + "T12:00");
  await label("Parking rate *").selectOption("fixed");
  await label(/Agreed stay total/).fill("135");
  assert.match(await dialog.locator(".priorReview").innerText(), /\$135\.00/);
  await label("Parking rate *").selectOption("standard");
  await dialog.getByText(/billable days/).waitFor();
  await label("Parking rate *").selectOption("monthly");
  await label(/Rate per month/).fill("350");
  await button("Add prior payment").click();
  await label("Payment date *").fill(before);
  await label(/Amount paid/).fill("200");
  await label("Payment method *").selectOption("Zelle");
  await label(/Reason for backdating/).fill("Already parked");
  await button("Add prior payment").click();
  await button("Remove payment 2").click();
  await page.reload();
  await dialog.getByText(/Restored what you entered/).waitFor();
  await dialog.getByText(/Next renewal/).waitFor();
  await dialog.getByText(/Balance due/).waitFor();
  assert.equal(await label(/Amount paid/).count(), 1);
  assert.equal(await label(/Amount paid/).inputValue(), "200");
  assert.match(await dialog.locator(".priorReview").innerText(), /\$500\.00/);
  const confirm = dialog.getByRole("checkbox", { name: /Confirm check-in/ });
  await confirm.press("Space");
  await label(/Amount paid/).fill("210");
  assert.equal(await confirm.isChecked(), false);
  assert.match(await dialog.locator(".priorReview").innerText(), /\$490\.00/);
  assert.ok(await dialog.evaluate((e) => e.scrollWidth <= e.clientWidth + 1));
  await confirm.press("Space");
  const saved = page.waitForResponse(
    (resp) =>
      resp.url().endsWith("/api/demo") &&
      resp.request().postDataJSON().op === "priorWalk",
  );
  await button("Confirm backdated check-in").click();
  const result = await (await saved).json();
  assert.ok(result.data?.rental, result.error);
  await dialog.getByText("Reservation folio").waitFor();
  const { data } = await (
    await page.request.post(fictionalUrl + "/api/demo", {
      data: { op: "read", p: {} },
    })
  ).json();
  const stay = data.rentals.find((x) => x.id === result.data.rental);
  assert.equal(stay.monthly_start, before);
  assert.equal(stay.months.length, 2);
  assert.equal(stay.price, 700);
  assert.equal(stay.state, "active");
  const receipt = data.payments.find((x) => x.rental === stay.id);
  assert.equal(receipt.amount, 210);
  assert.equal(receipt.created.slice(0, 10), before);
  assert.deepEqual(errors, []);
  console.log(
    "Backdated check-in mobile access, draft, keyboard, monthly invoices and prior receipt passed",
  );
} finally {
  await browser.close();
}
