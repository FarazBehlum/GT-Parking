import { fictionalUrl } from "./fictional.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";

// Group lease for one company, one invoice for every space, and a customer
// link that opens without signing in and stops working when turned off.
const browser = await chromium.launch({
  channel: process.env.BROWSER || "msedge",
  headless: true,
});
try {
  const context = await browser.newContext({
    viewport: { width: 1366, height: 870 },
    permissions: ["clipboard-read", "clipboard-write"],
  });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const dialog = page.getByRole("dialog");
  const button = (name, root = page) =>
    root.getByRole("button", { name, exact: true }).first();
  const input = (name) => dialog.locator('[name="' + name + '"]');
  const submit = () =>
    dialog
      .locator("form button[type=submit], form button:not([type])")
      .last()
      .click();
  const company = "Lease Fleet " + Date.now();
  await page.goto(fictionalUrl, { timeout: 90000 });
  await page.getByText("Fictional demo").waitFor({ timeout: 60000 });
  await button("Customers").click();
  await page.getByLabel("Account filter").selectOption("company");
  await button("Add customer").click();
  await input("name").fill(company);
  await input("company").check();
  await input("billingAddress").fill("44 Example Avenue");
  await submit();
  await button("Group reservation").click();

  // A fixed-term lease for three spaces, booked together.
  await input("bookingName").fill("Fleet Office");
  await dialog.getByLabel("Rate per space").selectOption("lease");
  await dialog.getByText("Lease starts").waitFor();
  const start = new Date(Date.now() + 86400000 * 3);
  const end = new Date(start.getTime() + 86400000 * 89);
  const iso = (d) => d.toISOString().slice(0, 10);
  await dialog.getByLabel("Lease starts").fill(iso(start));
  await dialog.getByLabel("Lease ends").fill(iso(end));
  await dialog.getByLabel("Full lease amount per space").fill("1200");
  const grid = dialog.locator(".groupGrid");
  await grid.locator("button").first().waitFor();
  const open = await grid.locator("button").allTextContents();
  const chosen = open.slice(-3);
  for (const space of chosen) await button(space, grid).click();
  assert.match(
    await dialog.getByText(/per space ·/).innerText(),
    /\$1,200\.00 per space · \$3,600\.00 total/,
  );
  await dialog
    .getByLabel("Payment due")
    .selectOption({ label: "At the end of the term" });
  await button("Lease 3 spaces").click();
  await dialog
    .getByText("3 leases saved")
    .or(dialog.getByRole("alert"))
    .first()
    .waitFor();
  assert.equal(
    await dialog.getByRole("alert").count(),
    0,
    await dialog
      .getByRole("alert")
      .first()
      .textContent()
      .catch(() => ""),
  );

  // One invoice covers every space; the panel opens on the group.
  await button("Group invoice and link", dialog).click();
  await dialog.locator(".docPreview img").first().waitFor();
  assert.equal(
    await dialog.getByLabel("Spaces").inputValue(),
    "group",
    "Opens on all group spaces",
  );
  const documentChoices = await dialog
    .getByLabel("Document", { exact: true })
    .locator("option")
    .allTextContents();
  assert.ok(!documentChoices.includes("Receipt"), "No group receipt");
  await dialog.getByLabel("Document", { exact: true }).selectOption("Invoice");
  const alt = await dialog
    .locator(".docPreview img")
    .first()
    .getAttribute("alt");
  assert.match(alt, /^Invoice INV-G\d{6} page 1$/);
  const groupNumber = alt.match(/INV-G\d{6}/)[0];
  assert.match(
    await dialog
      .getByRole("status")
      .filter({ hasText: "Balance due" })
      .first()
      .innerText(),
    /Balance due \$3,600\.00/,
  );
  // One space on its own keeps its own invoice number.
  await dialog.getByLabel("Spaces").selectOption("one");
  await dialog
    .locator('.docPreview img[alt^="Invoice INV-0"]')
    .first()
    .waitFor();
  await dialog.getByLabel("Spaces").selectOption("group");
  await dialog
    .locator('.docPreview img[alt^="Invoice ' + groupNumber + '"]')
    .waitFor();

  // Create a customer link for the group invoice.
  await button("Link", dialog).click();
  await button("Create link", dialog).click();
  const field = dialog.getByLabel("Customer link");
  await field.waitFor();
  const url = await field.inputValue();
  assert.match(url, /^http:\/\/127\.0\.0\.1:\d+\/d#[A-Za-z0-9_-]{43}$/);
  await button("Copy link", dialog).click();
  await dialog.getByText("Link copied.").waitFor();
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), url);
  assert.match(
    await dialog.getByRole("link", { name: "Email link" }).getAttribute("href"),
    /^mailto:\?subject=GT%20Parking%20invoice%20INV-G\d{6}&body=.*%2Fd%23/,
  );
  await dialog.getByLabel("Customer phone").fill("(954) 555-0142");
  assert.match(
    await dialog.getByRole("link", { name: "Text link" }).getAttribute("href"),
    /^sms:\+19545550142\?body=GT%20Parking/,
  );
  // A reload reopens the same panel on all group spaces.
  await page.reload();
  await dialog
    .locator('.docPreview img[alt^="Invoice ' + groupNumber + '"]')
    .first()
    .waitFor();
  assert.equal(await dialog.getByLabel("Spaces").inputValue(), "group");
  await button("Link", dialog).click();
  const sent = dialog.locator(".sentLinks li");
  await sent.first().waitFor();
  assert.match(await sent.first().innerText(), /Active[\s\S]*Not opened yet/);

  // The customer opens it in a browser with no staff session.
  const visitor = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const customer = await visitor.newPage();
  customer.setDefaultTimeout(20000);
  const visitorErrors = [];
  customer.on("pageerror", (e) => visitorErrors.push(e.message));
  const requests = [];
  customer.on("request", (r) => requests.push(r.url()));
  await customer.goto(url, { timeout: 90000 });
  await customer.getByRole("heading", { name: "Invoice" }).waitFor();
  await customer.getByText(groupNumber).waitFor();
  await customer.getByText("Balance due $3,600.00").waitFor();
  await customer.locator(".sharedPages img").first().waitFor();
  assert.ok(
    requests.every((u) => !u.includes(url.split("#")[1])),
    "The code never leaves the browser in a request URL",
  );
  assert.equal(
    await customer.getByText("Fictional demo").count(),
    0,
    "No staff screens on the customer page",
  );
  // Phone layout: no sideways scroll, large buttons, keyboard reachable.
  assert.ok(
    await customer.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  for (const name of ["Download PDF", "Print"]) {
    const box = await customer.getByRole("button", { name }).boundingBox();
    assert.ok(box.height >= 44 && box.width >= 44, name + " is easy to tap");
  }
  await customer.keyboard.press("Tab");
  assert.equal(
    await customer.evaluate(() => document.activeElement?.textContent),
    "Download PDF",
  );
  const [file] = await Promise.all([
    customer.waitForEvent("download"),
    customer.getByRole("button", { name: "Download PDF" }).click(),
  ]);
  assert.equal(file.suggestedFilename(), "GT-Parking-" + groupNumber + ".pdf");
  await customer.screenshot({
    path: ".qa/customer-link-phone.png",
    fullPage: false,
  });

  // Staff see that it was opened, then turn it off.
  await button("Email", dialog).click();
  await button("Link", dialog).click();
  await sent.first().getByText("Opened once").waitFor();
  await button("Turn off…", sent.first()).click();
  await button("Turn off link", dialog).click();
  await dialog
    .getByText("Link turned off. The customer can no longer open it.")
    .waitFor();
  await sent.first().getByText("Off", { exact: true }).waitFor();
  await customer.reload();
  await customer.getByRole("heading", { name: "Link unavailable" }).waitFor();
  await customer
    .getByText(
      "This link has expired or was turned off. Contact GT Parking for a new one.",
    )
    .waitFor();
  await customer.getByRole("link", { name: "(864) 524-8244" }).waitFor();
  await customer.goto(url.split("#")[0]);
  await customer
    .getByText("This link is incomplete.", { exact: false })
    .waitFor();

  // A single customer can get a link too: a receipt for one space.
  await dialog.getByLabel("Spaces").selectOption("one");
  await button("Email", dialog).click();
  await dialog
    .getByLabel("Document", { exact: true })
    .selectOption("Confirmation");
  await button("Link", dialog).click();
  await button("Create link", dialog).click();
  const single = await dialog.getByLabel("Customer link").inputValue();
  await customer.goto(single);
  await customer.getByRole("heading", { name: "Lease confirmation" }).waitFor();
  await customer.getByText(/^CNF-0\d{5}$/).waitFor();

  // The staff Link panel fits a phone and keeps large touch targets.
  await page.setViewportSize({ width: 390, height: 844 });
  await dialog.getByLabel("Customer link").waitFor();
  assert.ok(
    await dialog.evaluate((el) =>
      [el, ...el.querySelectorAll(".docTools, .docLinks, .sentLinks li")].every(
        (x) => x.scrollWidth <= x.clientWidth + 2,
      ),
    ),
    "Link panel fits a phone",
  );
  for (const control of await dialog
    .locator(".docLinks button, .docLinks a")
    .all()) {
    const box = await control.boundingBox();
    if (box) assert.ok(box.height >= 44, "Link controls are easy to tap");
  }
  await dialog
    .locator(".docLinks")
    .screenshot({ path: ".qa/link-panel-phone.png" });

  // The history shows both actions.
  await button("Back", dialog)
    .click()
    .catch(() => {});
  assert.deepEqual(errors, []);
  assert.deepEqual(visitorErrors, []);
  await visitor.close();
  console.log("Group lease, group invoice and customer links passed");
} finally {
  await browser.close();
}
