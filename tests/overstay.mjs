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
  let posted;
  await page.route("**/api/demo", (route) => {
    const { op, p } = route.request().postDataJSON();
    if (op === "checkout") posted = p;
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
