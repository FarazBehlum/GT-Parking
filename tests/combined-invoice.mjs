import { fictionalUrl } from "./fictional.mjs";
import { chromium } from "playwright";
import { PDFDocument, PDFName } from "pdf-lib";
import { inflateSync } from "node:zlib";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: process.env.BROWSER || "msedge",
});
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(30000);
  await page.route("**/api/demo", async (route) => {
    // These five renderer-only stays exist solely in the mocked read below.
    if (
      route.request().method() === "POST" &&
      route.request().postDataJSON().op === "combinedInvoice"
    )
      return route.fulfill({ json: { data: {} } });
    if (
      route.request().method() !== "POST" ||
      route.request().postDataJSON().op !== "read"
    )
      return route.continue();
    const response = await route.fetch({ timeout: 90000 }),
      json = await response.json(),
      d = json.data;
    const [a, b] = d.customers;
    Object.assign(a, { name: "Fleet Payer", email: "billing@example.com" });
    Object.assign(b, { name: "Other Profile", email: "private@example.com" });
    d.rentals = d.rentals
      .filter((r) => r.vehicle && r.state !== "cancelled")
      .slice(0, 5);
    d.payments = [];
    d.reportScope = undefined;
    d.rentals.forEach((r, i) => {
      Object.assign(r, {
        customer: i < 2 ? a.id : b.id,
        price: 100,
        months: [],
        charges: [],
        discounts: [],
      });
      Object.assign(
        d.vehicles.find((x) => x.id === r.vehicle),
        { plate: "TRUCK" + i, customer: r.customer },
      );
    });
    const [one, two, three] = d.rentals;
    one.charges = [
      {
        id: 1,
        month: 1,
        amount: 25.5,
        description: "Gate service",
        created: one.arrival,
      },
    ];
    two.discounts = [{ id: 1, month: 1, amount: 10 }];
    three.months = [
      { amount: 60, due: "2026-11-01", start: "2026-11-01", end: "2026-12-01" },
      { amount: 40, due: "2026-12-01", start: "2026-12-01", end: "2027-01-01" },
    ];
    d.payments = [
      { id: 1, kind: "payment", amount: 50 },
      { id: 2, kind: "refund", amount: -5 },
    ].map((p) => ({
      ...p,
      method: "Cash",
      billing_month: 1,
      rental: three.id,
      created: three.arrival,
    }));
    await route.fulfill({ response, json });
  });
  await page.goto(fictionalUrl, { timeout: 90000 });
  const button = (name) =>
    page.getByRole("button", { name, exact: true }).first();
  await button("Customers").click({ timeout: 90000 });
  await page.locator(".accountRow").filter({ hasText: "Fleet Payer" }).click();
  await button("Combined invoice").click();
  const dialog = page.getByRole("dialog");
  await button("Select all").click();
  await dialog.getByRole("searchbox").fill("Other Profile");
  await dialog.locator(".mergeOption").first().click();
  await button("Select all").click();
  assert.equal(await dialog.locator(".invoicePick").count(), 6);
  assert.ok(await button("Preview combined invoice").isDisabled());
  await dialog.getByLabel(/I confirmed/).check();
  await page.setViewportSize({ width: 375, height: 820 });
  assert.ok(await dialog.evaluate((e) => e.scrollWidth <= e.clientWidth));
  await dialog.getByText("Balance due $470.50").waitFor();
  await button("Preview combined invoice").click();
  await button("Download PDF").waitFor();
  async function download(label) {
    const [f] = await Promise.all([
      page.waitForEvent("download"),
      button(label).click(),
    ]);
    return readFile(await f.path());
  }
  const pdf = await download("Download PDF");
  const draft = (await download("Download email draft")).toString();
  assert.ok(draft.includes("To: billing@example.com"));
  assert.equal(draft.split("Content-Type: application/pdf").length, 2);
  assert.ok(draft.replace(/\s/g, "").includes(pdf.toString("base64")));
  const doc = await PDFDocument.load(pdf);
  const text = doc
    .getPages()
    .flatMap((p) => {
      const streams = p.node.lookup(PDFName.of("Contents"));
      return streams.asArray().map((ref) =>
        Array.from(
          inflateSync(doc.context.lookup(ref).contents)
            .toString()
            .matchAll(/<([0-9A-F]+)> Tj/g),
          (m) => Buffer.from(m[1], "hex").toString("latin1"),
        ).join(" "),
      );
    })
    .join(" ");
  for (const word of [
    "Fleet Payer",
    "Gate service",
    "$470.50",
    "$45.00",
    "$10.00",
    "Refund #2",
    ...Array.from({ length: 5 }, (_, i) => "TRUCK" + i),
  ])
    assert.ok(text.includes(word), word);
  assert.ok(!text.includes("private@example.com"));
  console.log(
    "Five trucks, two profiles, six periods, fees, discounts, refund, PDF, email draft and phone passed",
  );
} finally {
  await browser.close();
}
