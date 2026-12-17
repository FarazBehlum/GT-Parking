import { fictionalUrl } from "./fictional.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import Papa from "papaparse";
const browser = await chromium.launch({
  channel: process.env.BROWSER || "msedge",
});
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  page.setDefaultTimeout(14000);
  const errors = [],
    leaks = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (req) => {
    if ((req.url() + (req.postData() || "")).includes("PRIVATE_844"))
      leaks.push(req.method());
  });
  const btn = (name) => page.getByRole("button", { name, exact: true }).first();
  const click = (name) => btn(name).click();
  const row = (name) =>
    page.locator(".mcLinks .mcRow").filter({ hasText: name }).first().click();
  const detail = page.locator(".mcLinks .mcDetail");
  const note = detail.getByRole("textbox");
  const verify = detail.getByRole("checkbox");
  const select = detail.getByRole("combobox");
  const fits = async () =>
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  await page.goto(fictionalUrl, { timeout: 90000 });
  await click("Migration Center");
  await click("Customers & duplicates");
  await click("Try fictional data");
  await click("Keep as primary");
  await row("Customer 8");
  await select.selectOption("Customer 7");
  await verify.press("Space");
  assert(await btn("Confirm link").isDisabled());
  await note.fill("PRIVATE_844 verified by phone");
  await click("Confirm link");
  await row("Customer 7");
  await note.fill("Check dependency");
  assert(await btn("Place on hold").isDisabled());
  await click("Payment matching");
  await detail.getByText(/Possible repeated receipt/).waitFor();
  await verify.check();
  assert(await btn("Confirm match").isDisabled());
  await note.fill("Verified original receipt");
  await click("Confirm match");
  await row("Payment 8");
  await detail.getByText(/Space differs/).waitFor();
  await select.selectOption("Payment 7");
  await verify.check();
  await note.fill("Confirmed duplicate");
  await click("Exclude duplicate");
  await page.getByText("$60.00 matched").waitFor();
  if (process.env.LINK_SHOT)
    await page.screenshot({ path: process.env.LINK_SHOT });
  await page.setViewportSize({ width: 390, height: 844 });
  await row("Payment 9");
  await select.selectOption("Reservation 7");
  await verify.check();
  assert(await btn("Confirm match").isDisabled());
  await note.fill("Verified reservation advance");
  await click("Confirm match");
  await page.getByText("$90.00 matched").waitFor();
  await fits();
  const dl = page.waitForEvent("download");
  await click("Save review file");
  const saved = await readFile(await (await dl).path());
  assert.equal(JSON.parse(saved).log.length, 5);
  await click("Close review");
  const upload = (files) =>
    page.getByLabel("Customer and payment files").setInputFiles(files);
  await upload([
    { name: "resume.json", mimeType: "application/json", buffer: saved },
  ]);
  await page.getByText("$90.00 matched").waitFor();
  await row("Payment 9");
  await note.fill("Reopened for review");
  await click("Place on hold");
  await page.getByText("$60.00 matched").waitFor();
  page.once("dialog", (d) => d.accept());
  await click("Close review");
  const sheet = (name, rows) => ({
    name,
    mimeType: "text/csv",
    buffer: Buffer.from(
      Papa.unparse([...Array.from({ length: 5 }, () => [""]), ...rows]),
    ),
  });
  const payment = sheet("payments.csv", [
    [
      "",
      "Payment Date",
      "Customer Name",
      "Spot Number",
      "Total Paid",
      "Payment Method",
      "Employee Name",
      "Stay ID",
      "Outstanding Balance",
      "Paid to Date",
    ],
    [
      "",
      "01/03/2025",
      "PRIVATE_844",
      "12",
      "$22.50",
      "Card",
      "Pat",
      "007",
      "$0",
      "$700",
    ],
    ["", "01/03/2025", "PRIVATE_844", "13", "", "Cash", "Pat", "7", "", "$99"],
  ]);
  const reservations = sheet("reservations.csv", [
    [
      "",
      "Reservation ID",
      "Customer Name",
      "Phone Number",
      "Arrival Date",
      "Departure Date",
      "Assigned Spot",
      "Total Price",
      "Reservation Status",
    ],
    [
      "",
      "7",
      "PRIVATE_844",
      "",
      "01/02/2025",
      "01/03/2025",
      "12",
      "$22.50",
      "Confirmed",
    ],
  ]);
  await upload([payment, reservations]);
  await detail.getByText(/No matching ID/).waitFor();
  await detail
    .getByText(/Square/)
    .first()
    .waitFor();
  await select.selectOption("Reservation 7");
  await note.fill("Receipt verified against reservation");
  await verify.check();
  await click("Confirm match");
  await page.getByText("$22.50 matched").waitFor();
  await row("Payment 8");
  await detail.getByText(/No valid positive/).waitFor();
  await verify.check();
  assert(await btn("Confirm match").isDisabled());
  await fits();
  page.once("dialog", (d) => d.accept());
  await click("Close review");
  const header = Array(48).fill("");
  Object.assign(header, {
    1: "Spot Number",
    2: "Status",
    3: "Customer Name",
    15: "Stay ID",
    26: "Stay ID",
    27: "Spot Number",
    28: "Customer Name",
    35: "Amount Due",
    41: "Previously Recorded Paid",
    46: "Amount Paid",
  });
  const stay = Array(48).fill("");
  Object.assign(stay, {
    1: "12",
    2: "Occupied",
    3: "PRIVATE_844",
    15: "007",
    26: "007",
    27: "12",
    28: "PRIVATE_844",
    35: "22.50",
    41: "22.50",
    46: "22.50",
  });
  const spots = sheet("spots.csv", [header, stay]);
  const customers = sheet("customers.csv", [
    [
      "",
      "Customer Name",
      "Company Name",
      "Phone Number",
      "Email",
      "Truck Plate",
      "Trailer Plate",
    ],
    ["", "PRIVATE_844", "Demo", "5550100055", "", "AAA", "BBB"],
  ]);
  const monthly = sheet("monthly.csv", [
    [
      "",
      "Customer Name",
      "Spot Number",
      "Monthly Rate",
      "Next Payment Date",
      "",
      "",
      "Stay ID",
    ],
    ["", "PRIVATE_844", "12", "300", "02/01/2025", "", "", "007"],
  ]);
  await upload([spots, monthly, customers, reservations, payment]);
  await page.getByText("5 identity rows · 2 payment rows").waitFor();
  assert.equal(await select.inputValue(), "Stay 7");
  await detail.getByText(/Previously recorded/).waitFor();
  await verify.check();
  await click("Confirm match");
  await page.getByText("$22.50 matched").waitFor();
  await click("Customers & duplicates");
  await row("Customer 7");
  await detail.getByText(/Possible customer matches/).waitFor();
  assert.equal(await detail.locator(".linkHint").count(), 4);
  assert.deepEqual(errors, []);
  assert.deepEqual(leaks, []);
  console.log(
    "Identity links, receipt checks, duplicate exclusion, manual match, local resume and mobile layout passed",
  );
} finally {
  await browser.close();
}
