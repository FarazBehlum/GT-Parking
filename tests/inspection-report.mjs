import { fictionalUrl } from "./fictional.mjs";
import { chromium } from "playwright";
import { PDFDocument } from "pdf-lib";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
// Run on a fresh fictional demo: marking the rest of an inspection empty, and
// the performance report PDF.
const browser = await chromium.launch({
  channel: process.env.BROWSER || "msedge",
});
const page = await browser.newPage({
  viewport: { width: 390, height: 844 },
  acceptDownloads: true,
});
const button = (name) => page.getByRole("button", { name, exact: true });
const fits = async () =>
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  );
const tall = async (locator) =>
  assert.ok((await locator.boundingBox()).height >= 44);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.setDefaultTimeout(15000);
try {
  await page.goto(fictionalUrl, { timeout: 90000 });
  await button("Inspections").click({ timeout: 60000 });
  await button("Start inspection").click();
  const select = page.getByLabel("Jump to unchecked space");
  const options = async () =>
    (await select.locator("option").allTextContents()).map((t) =>
      t.replace(/^#\d+ · /, ""),
    );
  const open = (list) =>
    list.filter((s) =>
      ["No current assignment", "Reserved", "Blocked"].includes(s),
    ).length;
  const panel = page.locator(".markEmpty");
  await panel.waitFor();
  const before = await options();
  const total = before.length;
  const empties = open(before);
  assert.ok(empties > 2 && empties < total);
  await panel
    .getByText(`${empties} unchecked spaces have no vehicle`)
    .waitFor();

  // Log the one vehicle seen in an open space first.
  await select.selectOption(
    await select
      .locator("option")
      .filter({ hasText: "No current assignment" })
      .first()
      .getAttribute("value"),
  );
  await page.getByLabel("Vehicle present").check();
  await page.getByLabel("Plate, unit or trailer").fill("SEEN1");
  await button("Save and next").click();
  await page.getByText(/Vehicle present · Sent to review/).waitFor();
  const left = empties - 1;
  const mark = button(`Mark ${left} empty…`);
  await tall(mark);
  await fits();

  // Keyboard: open the confirmation, back out with Escape, focus returns.
  await mark.focus();
  await page.keyboard.press("Enter");
  const confirmBox = page.locator(".markEmptyConfirm");
  await confirmBox.waitFor();
  assert.ok(await confirmBox.evaluate((n) => n === document.activeElement));
  await confirmBox.getByText(`Mark ${left} spaces empty?`).waitFor();
  await confirmBox
    .getByText(`${total - empties} checked-in or leased spaces still need`)
    .waitFor();
  await tall(button(`Mark ${left} empty`));
  await tall(button("Cancel"));
  await fits();
  await page.keyboard.press("Escape");
  await confirmBox.waitFor({ state: "detached" });
  assert.ok(await mark.evaluate((n) => n === document.activeElement));

  await mark.click();
  await button(`Mark ${left} empty`).click();
  await page
    .getByText(
      `Marked ${left} spaces empty. ${total - empties} spaces left to check.`,
    )
    .waitFor();
  await panel.waitFor({ state: "detached" });
  await page.getByText(`Round 1 · ${empties} of ${total} checked`).waitFor();
  const after = await options();
  assert.equal(after.length, total - empties);
  assert.equal(open(after), 0);
  await page.getByText(/Finish round ·/).click();
  await page.getByLabel("Why are spaces being skipped?").fill("Bulk test");
  await button("Finish inspection").click();
  await page
    .getByText(/Marked empty with the other open spaces/)
    .first()
    .waitFor();
  await button("Review (1)").waitFor();
  await fits();

  // Retire old scripts before the first visit to Reports (D-065).
  await page.route(/\/_next\/static\/.+\.js(\?|$)/, (route) =>
    route.fulfill({ status: 404, body: "" }),
  );
  await button("Reports").click();
  const download = button("Download full PDF");
  await download.waitFor();
  await fits();
  await page.setViewportSize({ width: 1366, height: 840 });
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    download.click(),
  ]);
  const name = file.suggestedFilename();
  assert.match(
    name,
    /^GT-Performance-\d{4}-\d{2}-01-to-\d{4}-\d{2}-\d{2}\.pdf$/,
  );
  const bytes = await readFile(await file.path());
  assert.equal(bytes.subarray(0, 5).toString(), "%PDF-");
  const pdf = await PDFDocument.load(bytes);
  assert.ok(pdf.getPageCount() >= 3);
  assert.match(pdf.getTitle(), /Performance report/);
  await page
    .getByText(`Downloaded ${name} · ${pdf.getPageCount()} pages`)
    .waitFor();
  await button("Last month").click();
  const [previous] = await Promise.all([
    page.waitForEvent("download"),
    download.click(),
  ]);
  assert.notEqual(previous.suggestedFilename(), name);
  const filtered = button("Download filtered PDF");
  await button("By space").click();
  await page.getByRole("searchbox", { name: "Space number" }).fill("14");
  const [spaceFile] = await Promise.all([
    page.waitForEvent("download"),
    filtered.click(),
  ]);
  assert.match(spaceFile.suggestedFilename(), /^GT-Spaces-14-/);
  const spacePdf = await PDFDocument.load(
    await readFile(await spaceFile.path()),
  );
  assert.equal(spacePdf.getPageCount(), 1);
  assert.match(spacePdf.getTitle(), /Space performance/);

  // An impossible range blocks date-dependent reports but never hides the fix.
  await page.getByLabel("From").fill("2099-01-01");
  assert.ok(await download.isDisabled());
  assert.ok(await filtered.isDisabled());
  await button("Outstanding").click();
  await page.getByText(/Choose a start date/).waitFor();
  assert.ok(await page.getByLabel("From").isVisible());
  await page.getByLabel("Invoice age").selectOption({ label: "Overdue" });
  const [outstandingFile] = await Promise.all([
    page.waitForEvent("download"),
    filtered.click(),
  ]);
  assert.match(outstandingFile.suggestedFilename(), /^GT-Outstanding-Overdue-/);
  const ledger = await PDFDocument.load(
    await readFile(await outstandingFile.path()),
  );
  assert.match(ledger.getTitle(), /Outstanding invoices/);
  await button("This month").click();
  assert.ok(await download.isEnabled());
  await page.setViewportSize({ width: 390, height: 844 });
  await fits();
  assert.deepEqual(errors, []);
  console.log("Mark the rest empty and performance report PDF passed");
} finally {
  await browser.close();
}
