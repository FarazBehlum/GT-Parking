import { fictionalUrl } from "./fictional.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { formatInTimeZone } from "date-fns-tz";

// Only run against the disposable fictional lot.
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
const date = (days) =>
  formatInTimeZone(
    new Date(Date.now() + days * 86400000),
    "America/New_York",
    "yyyy-MM-dd",
  );
mkdirSync(".local-qa", { recursive: true });
const lot = await post("read");
const space = lot.spaces.find(
  (s) => !s.blocked && !lot.rentals.some((r) => r.space === s.id),
).id;
const { rental } = await post("reserve", {
  name: "Jordan Example",
  plate: "LETTER-1",
  space,
  arrivalDate: date(1),
  departureDate: date(3),
  terms: "advance",
  ratePlan: "standard",
  price: 60,
});
await post("payment", { rental, amount: 60, method: "Zelle" });
const number = "CNF-" + String(rental).padStart(6, "0");
const browser = await chromium.launch({
  channel: process.env.BROWSER || "msedge",
});
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(25000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const dialog = page.getByRole("dialog");
  const button = (name) =>
    dialog.getByRole("button", { name, exact: true }).first();
  const preview = dialog.locator(
    '.docPreview img[alt="Cancellation letter ' + number + ' page 1"]',
  );
  const fits = async () =>
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  await page.goto(fictionalUrl);
  await page
    .getByLabel("Search by confirmation, space, name, phone or plate")
    .fill(number);
  await page.getByText("Jordan Example").first().click();
  assert.equal(await button("Cancellation letter").count(), 0);
  await button("Cancel reservation").click();
  await dialog.locator("[name=reason]").fill("PRIVATE STAFF REASON");
  await dialog
    .locator("form button[type=submit], form button:not([type])")
    .last()
    .click();
  // The stay reopens with the letter as its main action.
  await button("Cancellation letter").click();
  await preview.waitFor();
  await dialog.getByText("$60.00 is still on record").waitFor();
  assert.deepEqual(
    await dialog
      .getByLabel("Document", { exact: true })
      .locator("option")
      .allTextContents(),
    ["Cancellation letter"],
  );
  await fits();
  await page.screenshot({ path: ".local-qa/letter-phone.png" });

  // Text message
  await button("Text").click();
  const body = await dialog.getByLabel("Message").inputValue();
  assert.match(body, /Cancellation letter CNF-/);
  assert.match(body, /\$60\.00 on record/);
  assert.doesNotMatch(body, /PRIVATE|Total/);
  // Email draft with the PDF attached
  await button("Email").click();
  await dialog.getByLabel("Send to").fill("jordan@example.com");
  const saved = async (name) => {
    const [file] = await Promise.all([
      page.waitForEvent("download"),
      button(name).click(),
    ]);
    return file;
  };
  const draft = readFileSync(
    await (await saved("Create email draft")).path(),
    "utf8",
  );
  assert.match(draft, /Subject: GT Parking - Cancellation letter CNF-/);
  const file = await saved("Download PDF");
  assert.equal(
    file.suggestedFilename(),
    "GT-Parking-cancellation-" + number + ".pdf",
  );
  await button("Send cancellation letter").click();
  await dialog.getByText("Sent cancellation letter " + number).waitFor();

  // Customer link, opened without signing in
  await button("Link").click();
  await button("Create link").click();
  const url = await dialog.getByLabel("Customer link").inputValue();
  await fits();
  const customer = await browser.newPage({
    viewport: { width: 390, height: 844 },
  });
  await customer.goto(url);
  await customer
    .getByRole("heading", { name: "Cancellation letter" })
    .waitFor();
  assert.doesNotMatch(await customer.locator("body").innerText(), /PRIVATE/);

  // After the refund, the letter and the open link both show it.
  const paid = (await post("read")).payments.find((p) => p.rental === rental);
  await post("refund", { original: paid.id, amount: 60, reason: "Cancelled" });
  await customer.reload();
  await customer.getByText("Nothing due").waitFor();
  await page.setViewportSize({ width: 1366, height: 1100 });
  await preview.screenshot({ path: ".local-qa/letter-paid.png" });
  await customer.setViewportSize({ width: 1000, height: 1300 });
  await customer
    .locator(".sharedPages img")
    .screenshot({ path: ".local-qa/letter-refunded.png" });
  assert.deepEqual(errors, []);
  console.log("Cancellation letter preview, text, email and link passed");
} finally {
  await browser.close();
}
