import { fictionalUrl } from "./fictional.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { formatInTimeZone } from "date-fns-tz";

// Only run against the disposable fictional lot. Database limits and roles
// for refunds are covered by db.mjs and security.mjs.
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
const lot = await post("read");
const taken = new Set(
  lot.rentals
    .filter((r) => ["active", "reserved"].includes(r.state))
    .map((r) => r.space),
);
const space = lot.spaces.find((s) => !s.blocked && !taken.has(s.id)).id;
const { rental } = await post("walk", {
  name: "Refund Driver",
  plate: "REFUND-1",
  space,
  departureDate: formatInTimeZone(
    new Date(Date.now() + 3 * 86400000),
    "America/New_York",
    "yyyy-MM-dd",
  ),
  terms: "advance",
  ratePlan: "standard",
  price: 90,
});
await post("payment", { rental, amount: 60, method: "Cash" });
await post("payment", { rental, amount: 30, method: "Zelle" });
const paid = async () =>
  (await post("read")).payments.filter((p) => p.rental === rental);
const cash = (await paid()).find((p) => p.method === "Cash");

const browser = await chromium.launch({
  channel: process.env.BROWSER || "msedge",
});
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(25000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(fictionalUrl, { timeout: 90000 });
  const dialog = page.getByRole("dialog");
  const button = (name) => dialog.getByRole("button", { name, exact: true });
  const line = (name) => dialog.locator("output", { hasText: name });
  const amount = dialog.getByLabel(/^Amount/);
  const shot = async (name) => {
    if (process.env.SHOT)
      await page.screenshot({ path: process.env.SHOT + "-" + name + ".png" });
  };
  const layout = async (name) => {
    for (const width of [320, 390, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      const wide = await dialog.evaluate((el) =>
        [el, ...el.querySelectorAll("*")]
          .filter((x) => x.scrollWidth > x.clientWidth + 1 && x.clientWidth)
          .map((x) => x.tagName + "." + x.className),
      );
      assert.deepEqual(wide, [], name + " overflows at " + width);
      await shot(name + "-" + width);
    }
    await page.setViewportSize({ width: 390, height: 844 });
  };
  // Open Adjust on the cash receipt from the stay.
  const adjust = async () => {
    await page
      .getByRole("button", { name: new RegExp("^Space " + space + " ") })
      .first()
      .press("Enter", { timeout: 60000 });
    const full = dialog.getByRole("button", { name: /Open stay|CNF-/ });
    if (!(await button("Change log").count())) await full.first().click();
    await dialog
      .locator(".receiptRow", { hasText: "#" + cash.id + " " })
      .filter({ hasText: "Cash" })
      .filter({ hasNotText: "against" })
      .getByRole("button", { name: "Adjust" })
      .press("Enter");
    await line("Left to refund").waitFor();
  };

  await adjust();
  await dialog.getByText("Refund Driver").waitFor();
  assert.match(await line("Paid").innerText(), /\$60\.00/);
  assert.match(await line("Left to refund").innerText(), /\$60\.00/);
  assert.equal(await line("Already refunded").count(), 0);
  await dialog.getByText(/more than one payment, \$90\.00/).waitFor();
  await layout("receipt");

  // A partial refund. Too much is stopped before it is sent.
  await button("Record refund").press("Enter");
  assert.match(await line("Paid").innerText(), /\$60\.00/);
  await amount.fill("61");
  await dialog
    .getByRole("alert")
    .getByText(/Only \$60\.00 is left/)
    .waitFor();
  await layout("over");
  await dialog.getByLabel(/^Reason/).fill("Left early");
  await dialog.locator("form button.primary").click();
  assert.equal((await paid()).length, 2);
  await amount.fill("20");
  assert.equal(await dialog.getByRole("alert").count(), 0);
  await dialog.locator("form button.primary").press("Enter");
  await dialog.waitFor({ state: "hidden" });
  assert.equal((await paid()).find((p) => p.original === cash.id).amount, -20);

  // Reverse the rest with one button and the keyboard.
  await adjust();
  assert.match(await line("Already refunded").innerText(), /\$20\.00/);
  assert.match(await line("Left to refund").innerText(), /\$40\.00/);
  await button("Reverse payment amount").press("Enter");
  const all = button("Use full amount · $40.00");
  assert.ok((await all.boundingBox()).height >= 44);
  await all.press("Enter");
  assert.equal(await amount.inputValue(), "40.00");
  await layout("reverse");
  await dialog.getByLabel(/^Reason/).fill("Entered twice");
  await dialog.locator("form button.primary").press("Enter");
  await dialog.waitFor({ state: "hidden" });
  const rows = (await paid()).filter((p) => p.original === cash.id);
  assert.deepEqual(rows.map((p) => [p.kind, p.amount]).sort(), [
    ["correction", -40],
    ["refund", -20],
  ]);

  // Nothing left: the receipt says so and offers no refund.
  await adjust();
  await dialog.getByText(/Nothing is left to refund/).waitFor();
  assert.equal(await button("Record refund").count(), 0);
  assert.equal(await button("Reverse payment amount").count(), 0);
  await layout("empty");
  assert.deepEqual(errors, []);
  console.log(
    "Refund amounts, limits, full amount, keyboard and layout passed",
  );
} finally {
  await browser.close();
}
