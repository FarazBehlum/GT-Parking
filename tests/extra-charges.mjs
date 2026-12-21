import { fictionalUrl } from "./fictional.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { formatInTimeZone } from "date-fns-tz";
import {
  PDFArray,
  PDFDocument,
  PDFRawStream,
  decodePDFRawStream,
} from "pdf-lib";

// Extra charges on a fictional demo: add them with what they are for, see
// them on the invoice with parking, remove one with a reason, keep a paid one,
// and check a group invoice and a customer link.
const url = fictionalUrl;
const zone = "America/New_York";
const today = formatInTimeZone(new Date(), zone, "yyyy-MM-dd");
const added = "Added " + formatInTimeZone(new Date(), zone, "MMM d, yyyy");
const long =
  "Tire service for the trailer: replaced right rear tire and checked air pressure on every wheel";
assert.ok(long.length <= 100);
// Text drawn on each page, one entry per drawn string.
async function pdfText(bytes) {
  const doc = await PDFDocument.load(bytes);
  const pages = doc.getPages().map((page) => {
    const contents = page.node.Contents();
    const streams =
      contents instanceof PDFArray
        ? contents.asArray().map((ref) => doc.context.lookup(ref))
        : [contents];
    const raw = streams
      .map((s) =>
        Buffer.from(
          s instanceof PDFRawStream
            ? decodePDFRawStream(s).decode()
            : s.getContents(),
        ).toString("latin1"),
      )
      .join("\n");
    return [...raw.matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g)].map((m) =>
      Buffer.from(m[1], "hex").toString("latin1"),
    );
  });
  return { pages, all: pages.flat() };
}
// Each total label is followed by its amount.
const totalOf = (lines, label) => lines[lines.indexOf(label) + 1];

const browser = await chromium.launch({
  channel: process.env.BROWSER || "msedge",
});
try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
  });
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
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
  const fits = async () =>
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    );
  const download = async () => {
    await button("Invoices & receipts", dialog).click();
    await dialog.getByLabel("Document").selectOption("Invoice");
    const [file] = await Promise.all([
      page.waitForEvent("download"),
      button("Download PDF", dialog).click(),
    ]);
    return {
      name: file.suggestedFilename(),
      bytes: await readFile(await file.path()),
    };
  };
  await page.goto(url, { timeout: 90000 });
  await page.getByText("Fictional demo").waitFor({ timeout: 60000 });
  const data = await api("read");
  const free = data.spaces.filter(
    (s) => !s.blocked && !data.rentals.some((r) => r.space === s.id),
  );
  const name = "Charge folio " + Date.now();
  const { rental } = await api("walk", {
    space: free[0].id,
    name,
    terms: "advance",
    ratePlan: "standard",
    price: 30,
    departureDate: today,
  });
  await api("payment", { rental, amount: 30, method: "Cash" });
  const search = page.getByLabel(
    "Search by confirmation, space, name, phone or plate",
  );
  const reference = "CNF-" + String(rental).padStart(6, "0");
  const open = async () => {
    if (await dialog.isVisible()) await button("Close", dialog).click();
    await button("Refresh").click();
    await search.fill(reference);
    await page.getByText(name, { exact: false }).first().click();
    await dialog.locator(".folioSummary").waitFor();
  };
  await open();
  await dialog.getByText("Balance $0.00", { exact: true }).waitFor();

  // Phone: add a charge. The description field takes focus first.
  await button("Add extra charge", dialog).click();
  const what = dialog.getByLabel("What is it for?");
  assert.ok(await what.evaluate((el) => el === document.activeElement));
  await dialog.getByText("Printed on the customer’s invoice").waitFor();
  await page.keyboard.type("Trailer wash");
  await dialog.getByLabel("Amount ($)").fill("25");
  await dialog.getByText("New invoice balance $25.00").waitFor();
  await fits();
  for (const label of ["Cancel", "Add charge"]) {
    const box = await button(label, dialog).boundingBox();
    assert.ok(box.height >= 44, label + " is easy to tap");
  }
  await button("Add charge", dialog).click();
  await dialog
    .getByText("$25.00 charge added for Trailer wash.", { exact: true })
    .waitFor();
  await dialog.getByText("Balance $25.00", { exact: true }).waitFor();
  await dialog.getByText("Extra charges $25.00", { exact: true }).waitFor();
  let saved = (await api("read")).rentals.find((r) => r.id === rental);
  assert.equal(saved.price, 30);
  assert.deepEqual(
    saved.charges.map((c) => [c.amount, c.description, c.month]),
    [[25, "Trailer wash", 1]],
  );

  // Keyboard only: open the form, fill it and submit with Enter.
  await button("Add extra charge", dialog).focus();
  await page.keyboard.press("Enter");
  await page.keyboard.type(long);
  await page.keyboard.press("Tab");
  await page.keyboard.type("18.75");
  await page.keyboard.press("Enter");
  await dialog.getByText("Balance $43.75", { exact: true }).waitFor();
  await fits();

  // The invoice lists parking, then each charge, then the totals.
  const invoice = await download();
  assert.match(invoice.name, /INV-/);
  const text = await pdfText(invoice.bytes);
  assert.equal(text.pages.length, 1);
  const lines = text.all;
  const at = (value) => lines.indexOf(value);
  assert.ok(at("Truck & trailer parking") >= 0);
  assert.ok(at("Trailer wash") > at("Truck & trailer parking"));
  assert.ok(lines.includes("Extra charge · " + added));
  // The long description wraps onto a second line.
  const wrapped = lines.findIndex((l) => long.startsWith(l) && l.length > 10);
  assert.ok(wrapped > 0, "long description is drawn");
  assert.equal(lines[wrapped] + " " + lines[wrapped + 1], long);
  assert.equal(lines[at("Trailer wash") + 4], "$25.00");
  assert.equal(totalOf(lines, "Invoice total"), "$73.75");
  assert.equal(totalOf(lines, "Net payments"), "$30.00");
  assert.equal(totalOf(lines, "BALANCE DUE"), "$43.75");
  await button("Close", dialog).click();

  // Desktop: remove the tire service with a reason. Both entries stay.
  await page.setViewportSize({ width: 1400, height: 850 });
  await open();
  await dialog.locator(".chargePanel summary").click();
  const tire = dialog
    .locator(".chargePanel .discountEntry")
    .filter({ hasText: long })
    .filter({ hasText: "Extra charge ·" });
  await button("Remove charge", tire).click();
  const why = dialog.getByLabel("Reason for removal");
  assert.ok(await why.evaluate((el) => el === document.activeElement));
  await dialog.getByText("New invoice balance $25.00").waitFor();
  await why.fill("Entered by mistake");
  await button("Remove charge", dialog.locator(".chargePanel form")).click();
  await dialog
    .getByText("$18.75 charge for " + long + " removed.", { exact: true })
    .waitFor();
  await dialog.getByText("Balance $25.00", { exact: true }).waitFor();
  saved = (await api("read")).rentals.find((r) => r.id === rental);
  assert.deepEqual(
    saved.charges.map((c) => [c.amount, c.original ?? null, c.reason ?? null]),
    [
      [25, null, null],
      [18.75, null, null],
      [-18.75, 2, "Entered by mistake"],
    ],
  );

  // A paid charge cannot be removed until the payment is refunded.
  await api("payment", { rental, amount: 25, method: "Zelle" });
  await open();
  await dialog.getByText("Balance $0.00", { exact: true }).waitFor();
  await dialog.locator(".chargePanel summary").click();
  await button(
    "Remove charge",
    dialog
      .locator(".chargePanel .discountEntry")
      .filter({ hasText: "Trailer wash" }),
  ).click();
  await dialog
    .getByText(
      "Payments exceed this invoice without the charge. Record a refund first.",
    )
    .waitFor();
  await dialog.getByLabel("Reason for removal").fill("Customer changed mind");
  assert.ok(
    await button(
      "Remove charge",
      dialog.locator(".chargePanel form"),
    ).isDisabled(),
  );
  await button("Cancel", dialog.locator(".chargePanel form")).click();

  // The change log names each charge and what it was for.
  await button("Change log", dialog).click();
  await dialog.getByText("Extra charge added").first().waitFor();
  await dialog.getByText("Extra charge removed").waitFor();
  await dialog.getByText("For · Trailer wash").waitFor();
  await dialog.getByText("Reason · Entered by mistake").waitFor();
  await page.keyboard.press("Escape");

  // A customer link shows the active charge and not the removed one.
  const link = await api("shareLink", { rental, kind: "Invoice" });
  const customer = await browser.newPage({
    viewport: { width: 390, height: 844 },
  });
  await customer.goto(url + "/d#" + link.token, { timeout: 90000 });
  const [linked] = await Promise.all([
    customer.waitForEvent("download"),
    customer.getByRole("button", { name: "Download PDF" }).click(),
  ]);
  const shared = (await pdfText(await readFile(await linked.path()))).all;
  assert.ok(shared.includes("Trailer wash"));
  assert.ok(!shared.some((l) => long.startsWith(l) && l.length > 10));
  assert.equal(totalOf(shared, "Invoice total"), "$55.00");
  await customer.close();

  // A group invoice lists each space, then each charge under its space.
  const fleet = (
    await api("customer", {
      name: "Charge Fleet " + Date.now(),
      company: "on",
      billingAddress: "101 Test Drive",
    })
  ).customer;
  const { rentals: ids } = await api("groupReserve", {
    bookingName: "Fleet Contact",
    customer: fleet,
    arrivalDate: "2039-02-10",
    departureDate: "2039-02-12",
    ratePlan: "standard",
    price: 60,
    terms: "advance",
    units: JSON.stringify([{ space: free[1].id }, { space: free[2].id }]),
  });
  const second = (await api("read")).rentals.find((r) => r.id === ids[1]);
  await api("charge", {
    rental: ids[1],
    revision: second.revision,
    month: 1,
    amount: 40,
    description: "Jump start",
  });
  await button("Refresh").click();
  await search.fill("CNF-" + String(ids[0]).padStart(6, "0"));
  await page.getByText("Fleet Contact", { exact: false }).first().click();
  await button("Invoices & receipts", dialog).click();
  await dialog.getByLabel("Spaces").selectOption("group");
  await dialog.getByLabel("Document").selectOption("Invoice");
  const [groupFile] = await Promise.all([
    page.waitForEvent("download"),
    button("Download PDF", dialog).click(),
  ]);
  assert.match(groupFile.suggestedFilename(), /INV-G/);
  const group = (await pdfText(await readFile(await groupFile.path()))).all;
  const jump = group.indexOf("Jump start");
  assert.ok(jump > group.lastIndexOf("Truck & trailer parking"));
  assert.equal(group[jump - 1], String(second.space));
  assert.equal(group[jump + 1], "Extra charge · " + added);
  assert.equal(totalOf(group, "Invoice total"), "$160.00");
  await page.keyboard.press("Escape");
  const cardName = "Fictional credit " + Date.now();
  const card = await api("walk", {
    space: free[3].id,
    name: cardName,
    terms: "departure",
    ratePlan: "standard",
    price: 30,
    departureDate: today,
  });
  await button("Refresh").click();
  await search.fill("CNF-" + String(card.rental).padStart(6, "0"));
  await page.getByText(cardName, { exact: false }).first().click();
  await button("Record payment", dialog).click();
  const method = dialog.locator("[name=method]");
  const rate = dialog.locator("[name=cardRate]");
  const accepted = dialog.locator("[name=confirmCardFee]");
  await method.selectOption("SquareFee");
  assert.equal(await rate.inputValue(), "5");
  const base = dialog.locator("[name=amount]");
  await base.fill("10.10");
  assert.match(await dialog.innerText(), /\$10\.61/);
  await accepted.press("Space");
  await base.fill("30");
  assert.equal(await accepted.isChecked(), false);
  await method.selectOption("Zelle");
  assert.equal(await rate.count(), 0);
  await method.selectOption("SquareFee");
  assert.match(await dialog.innerText(), /\$31\.50/);
  await base.fill("15");
  await accepted.check();
  await button("Split payment", dialog).click();
  assert.equal(await accepted.isChecked(), false);
  assert.equal(await method.inputValue(), "SquareFee");
  const secondMethod = dialog.locator("[name=method1]");
  assert.equal(await dialog.locator("[name=amount1]").inputValue(), "15.00");
  assert.equal(await secondMethod.inputValue(), "Zelle");
  assert.match(await dialog.innerText(), /\$30\.75/);
  await method.selectOption("Cash");
  assert.equal(await rate.count(), 0);
  await secondMethod.selectOption("SquareFee");
  await accepted.check();
  await button("Remove last receipt", dialog).click();
  assert.equal(await rate.count(), 0);
  await button("Split payment", dialog).click();
  await secondMethod.selectOption("SquareFee");
  assert.equal(await accepted.isChecked(), false);
  assert.match(await dialog.innerText(), /\$15\.75/);
  assert.match(await dialog.innerText(), /\$30\.75/);
  assert.ok(await dialog.evaluate((e) => e.scrollWidth <= e.clientWidth + 1));
  await accepted.press("Space");
  await button("Record payment", dialog).click();
  await dialog
    .getByText("Card processing fee $0.75", { exact: true })
    .waitFor();
  const charged = (await api("read")).payments.filter(
    (x) => x.rental === card.rental,
  );
  assert.deepEqual(
    charged.map((x) => [x.method, x.amount]),
    [
      ["Square", 15.75],
      ["Cash", 15],
    ],
  );
  const cardPdf = (await pdfText((await download()).bytes)).all;
  const feeIndex = cardPdf.indexOf("Card processing fee (5%)");
  assert.ok(feeIndex > cardPdf.indexOf("Truck & trailer parking"));
  assert.equal(cardPdf[feeIndex + 4], "$0.75");
  assert.equal(totalOf(cardPdf, "Invoice total"), "$30.75");
  assert.equal(totalOf(cardPdf, "Net payments"), "$30.75");
  console.log("Mobile split payment and itemized card fee PDF passed");
  assert.deepEqual(errors, []);
  console.log("Extra charges on stays, invoices, links and groups passed");
} finally {
  await browser.close();
}
