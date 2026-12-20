import { fictionalUrl } from "./fictional.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

// Invoice, receipt and confirmation as a picture on a fictional demo: copy it
// to the clipboard, download a JPG, a browser that cannot copy images, the
// keyboard and the phone layout.
const browser = await chromium.launch({
  ...(process.env.CHROME
    ? { executablePath: process.env.CHROME }
    : { channel: process.env.BROWSER || "msedge" }),
  headless: true,
});
// Size of a PNG or JPEG from its header.
function size(bytes) {
  if (bytes[0] === 0x89)
    return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
  for (let i = 2; i < bytes.length;) {
    const marker = bytes[i + 1];
    if (marker >= 0xc0 && marker <= 0xc2)
      return [bytes.readUInt16BE(i + 7), bytes.readUInt16BE(i + 5)];
    i += 2 + bytes.readUInt16BE(i + 2);
  }
}
try {
  const context = await browser.newContext({
    viewport: { width: 1366, height: 860 },
    acceptDownloads: true,
  });
  await context.grantPermissions(["clipboard-read", "clipboard-write"], {
    origin: fictionalUrl,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const dialog = page.locator("dialog[open]");
  async function openDocuments() {
    await page.goto(fictionalUrl, { timeout: 90000 });
    await page.getByRole("heading", { name: "Parking map" }).waitFor();
    await page
      .getByRole("button", { name: "Space 14 Reserved", exact: true })
      .click();
    await dialog.getByRole("button", { name: /Dune Freight 14/ }).click();
    await dialog
      .getByRole("button", { name: "Invoices & receipts", exact: true })
      .click();
    await dialog
      .getByLabel("Document", { exact: true })
      .selectOption("Confirmation");
    await dialog.locator(".docPreview img").first().waitFor();
  }
  await openDocuments();
  const pages = await dialog.locator(".docPreview img").count();
  const copy = dialog.getByRole("button", { name: "Copy image" });
  const jpg = dialog.getByRole("button", { name: "Download JPG" });

  // Copy puts one PNG of every page on the clipboard.
  await copy.click();
  const status = dialog
    .getByRole("status")
    .filter({ hasText: "as an image. Paste it" });
  await status.waitFor();
  assert.match(
    await status.innerText(),
    /^Copied reservation confirmation CNF-\d{6} as an image\./,
  );
  const copied = await page.evaluate(async () => {
    const [item] = await navigator.clipboard.read();
    const blob = await item.getType("image/png");
    return [item.types, [...new Uint8Array(await blob.arrayBuffer())]];
  });
  assert.deepEqual(copied[0], ["image/png"]);
  const png = Buffer.from(copied[1]);
  assert.deepEqual(size(png), [1530, 1980 * pages + 24 * (pages - 1)]);

  // Download JPG saves a JPEG named after the document.
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    jpg.click(),
  ]);
  assert.match(file.suggestedFilename(), /^GT-Parking-CNF-\d{6}\.jpg$/);
  const bytes = await readFile(await file.path());
  assert.deepEqual([...bytes.subarray(0, 3)], [0xff, 0xd8, 0xff]);
  assert.deepEqual(size(bytes), [1530, 1980 * pages + 24 * (pages - 1)]);

  // A two-page invoice comes out as one tall picture.
  await dialog.getByLabel("Document", { exact: true }).selectOption("Invoice");
  await dialog.locator(".docPreview img").first().waitFor();
  const [invoice] = await Promise.all([
    page.waitForEvent("download"),
    jpg.click(),
  ]);
  assert.match(invoice.suggestedFilename(), /^GT-Parking-INV-\d{6}\.jpg$/);
  const invoicePages = await dialog.locator(".docPreview img").count();
  assert.deepEqual(size(await readFile(await invoice.path())), [
    1530,
    1980 * invoicePages + 24 * (invoicePages - 1),
  ]);

  // Keyboard: Tab reaches Copy image and Enter copies.
  await page.evaluate(() => navigator.clipboard.writeText(""));
  await dialog.getByRole("button", { name: "Download PDF" }).focus();
  await page.keyboard.press("Tab");
  assert.equal(
    await page.evaluate(() => document.activeElement?.textContent),
    "Copy image",
  );
  await page.keyboard.press("Enter");
  await dialog
    .getByRole("status")
    .filter({ hasText: /^Copied invoice INV-\d{6}/ })
    .waitFor();

  // A browser that cannot copy pictures points to the JPG.
  await page.evaluate(() => {
    delete window.ClipboardItem;
  });
  await copy.click();
  await dialog
    .getByRole("alert")
    .filter({
      hasText:
        "This browser cannot copy images. Use Download JPG and attach the file.",
    })
    .waitFor();

  // Phone: both buttons are full touch targets and nothing scrolls sideways.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => sessionStorage.clear());
  await openDocuments();
  for (const name of ["Copy image", "Download JPG"]) {
    const box = await dialog.getByRole("button", { name }).boundingBox();
    assert.ok(box.height >= 44, name + " is a full touch target");
  }
  assert.ok(
    await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth),
    "Document panel fits a phone",
  );
  await page.screenshot({
    path: process.env.SHOT || "/dev/null",
    fullPage: false,
  });
  assert.deepEqual(errors, []);
  console.log(
    "Document image copy, JPG download, fallback, keyboard and phone layout passed",
  );
} finally {
  await browser.close();
}
