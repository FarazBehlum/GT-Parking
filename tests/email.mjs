import { fictionalUrl } from "./fictional.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";

// One-click email in the fictional demo: validation, the sent notice, the
// activity entry, server checks and the phone layout. Nothing is delivered.
const browser = await chromium.launch({
  channel: process.env.BROWSER || "msedge",
  headless: true,
});
try {
  const page = await browser.newPage({
    viewport: { width: 1366, height: 860 },
  });
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const downloads = [];
  page.on("download", (d) => downloads.push(d.suggestedFilename()));
  const click = (name, scope = page) =>
    scope.getByRole("button", { name, exact: true }).first().click();

  await page.goto(fictionalUrl, { timeout: 90000 });
  await page.getByRole("heading", { name: "Parking map" }).waitFor();
  await click("Space 14 Reserved");
  const dialog = page.locator("dialog[open]");
  await dialog.getByRole("button", { name: /Dune Freight 14/ }).click();
  await click("Invoices & receipts", dialog);
  await dialog
    .getByLabel("Document", { exact: true })
    .selectOption("Confirmation");
  await dialog.locator(".docPreview img").first().waitFor();

  const send = dialog.getByRole("button", { name: "Send confirmation" });
  const to = dialog.getByLabel("Send to");
  await to.fill("");
  assert.ok(await send.isDisabled(), "Send waits for a recipient");
  await to.fill("not-an-address");
  await send.click();
  await dialog
    .getByRole("alert")
    .filter({ hasText: "Enter one valid customer email address." })
    .waitFor();

  await to.fill("driver@example.com");
  await send.click();
  const status = dialog.getByRole("status").filter({ hasText: "Sent " });
  await status.waitFor();
  const notice = await status.innerText();
  assert.match(
    notice,
    /^Sent reservation confirmation CNF-0000\d\d to driver@example\.com at \d{1,2}:\d{2} [AP]M\. Demo mode: nothing was delivered\./,
  );
  const number = notice.match(/CNF-\d{6}/)[0];
  await dialog.getByRole("button", { name: "Send again" }).waitFor();
  assert.deepEqual(downloads, [], "Sending does not download a file");
  await to.fill("office@example.com");
  await send.waitFor();

  // The server rejects a document number that does not match the stay.
  const rejected = await page.evaluate(async () => {
    const response = await fetch("/api/demo", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        op: "emailDocument",
        p: {
          rental: 1,
          kind: "Confirmation",
          number: "CNF-000002",
          to: "a@example.com",
        },
      }),
    });
    return [response.status, (await response.json()).error];
  });
  assert.deepEqual(rejected, [
    400,
    "Reopen the stay and prepare the document again.",
  ]);

  // The send appears in team activity with the stay's confirmation number.
  await page.keyboard.press("Escape");
  await page.locator("dialog[open]").waitFor({ state: "detached" });
  await click("Team");
  await click("Activity");
  const entry = page
    .locator(".teamEvent")
    .filter({ hasText: "Document emailed" });
  await entry.first().waitFor();
  assert.equal(
    await entry.first().getByRole("button", { name: number }).count(),
    1,
  );

  // Phone: the email controls fit without sideways scrolling.
  await page.setViewportSize({ width: 390, height: 844 });
  // A reload reopens the last page; start this part from the map.
  await page.evaluate(() => sessionStorage.clear());
  await page.goto(fictionalUrl, { timeout: 90000 });
  await page.getByRole("heading", { name: "Parking map" }).waitFor();
  await click("Space 14 Reserved");
  await dialog.getByRole("button", { name: /Dune Freight 14/ }).click();
  await click("Invoices & receipts", dialog);
  await dialog
    .getByLabel("Document", { exact: true })
    .selectOption("Confirmation");
  await dialog.getByRole("button", { name: "Send confirmation" }).waitFor();
  assert.ok(
    await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth),
    "Document panel fits a phone",
  );
  const box = await dialog
    .getByRole("button", { name: "Send confirmation" })
    .boundingBox();
  assert.ok(box.height >= 44, "Send button is a full touch target");
  assert.deepEqual(errors, []);
  console.log(
    "One-click email demo, validation, activity and phone layout passed",
  );
} finally {
  await browser.close();
}
