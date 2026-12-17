import { fictionalUrl } from "./fictional.mjs";
import { chromium } from "playwright";
import { formatInTimeZone } from "date-fns-tz";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: process.env.BROWSER || "msedge",
});
const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const today = formatInTimeZone(new Date(), "America/New_York", "yyyy-MM-dd");
const dialog = p.getByRole("dialog");
const button = (name, root = dialog) =>
  root.getByRole("button", { name, exact: true }).first();
const input = (name) => dialog.locator('[name="' + name + '"]');
const stamp = Date.now();
const errors = [];
p.on("pageerror", (e) => errors.push(e.message));
p.setDefaultTimeout(12000);
async function book(plan) {
  await button("Monthly & leases", p).click();
  await button(plan === "lease" ? "New lease" : "New monthly stay", p).click();
  assert.equal(
    await p.locator(".availability [name=arrival]").inputValue(),
    today,
  );
  if (plan === "lease")
    await p.locator(".availability [name=departure]").fill("2040-12-31");
  await button("Find spaces", p).click();
  const available = p
    .locator('.availableGrid button:not([aria-label="Reserve space 113"])')
    .last();
  const space = (await available.getAttribute("aria-label")).split(" ").at(-1);
  await available.click();
  assert.equal(await dialog.getByLabel("Rate plan").inputValue(), plan);
  await input("name").fill(plan + " " + stamp);
  await input("price").fill("300");
  await button("Reserve space").click();
  await dialog.locator(".confirmationNumber").waitFor();
  return space;
}
try {
  await p.goto(fictionalUrl, { timeout: 90000 });
  await p.getByText("Fictional demo").waitFor({ timeout: 45000 });
  await book("monthly");
  const ref = await dialog.locator(".confirmationNumber").innerText();
  await button("Renew month").click();
  await input("price").fill("335");
  await input("reason").fill("New agreed rate");
  await dialog.getByRole("checkbox").check();
  await button("Confirm renewal").click();
  await dialog.locator(".periodRow").nth(1).waitFor();
  assert.equal(await dialog.locator(".confirmationNumber").innerText(), ref);
  await button("Record payment").click();
  await input("billingMonth").selectOption("2");
  assert.equal(Number(await input("amount").inputValue()), 335);
  await button("Record payment").click();
  await dialog.locator(".periodRow").nth(1).getByText("Paid").waitFor();
  assert.match(
    await dialog.locator(".periodRow").first().innerText(),
    /300\.00/,
  );
  await dialog.locator(".periodRow").nth(1).click();
  await dialog.locator(".docPreview img").waitFor();
  assert.match(
    await dialog.locator(".docPreview img").getAttribute("alt"),
    /-02 page/,
  );
  await button("Text").click();
  assert.match(
    await dialog.locator(".textDraft textarea").inputValue(),
    /Total \$335\.00 .*Paid \$335\.00/,
  );
  await dialog.getByLabel("Billing period").selectOption("0");
  await dialog.locator(".docPreview img").waitFor();
  assert.match(
    await dialog.locator(".textDraft textarea").inputValue(),
    /Total \$300\.00 .*Paid \$0\.00/,
  );
  await p.keyboard.press("Escape");
  const space = await book("lease");
  assert.equal(await button("Check in").count(), 0);
  await p.keyboard.press("Escape");
  await button("Parking map", p).click();
  await button("Space " + space + " Leased", p).waitFor();
  await button("Monthly & leases", p).click();
  await p.setViewportSize({ width: 390, height: 844 });
  await p
    .locator(".contractRow")
    .filter({ hasText: "lease " + stamp })
    .click();
  assert(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
  await button("End lease early").click();
  await input("reason").fill("Lease test release");
  await dialog.getByRole("checkbox").check();
  await button("End lease early").click();
  await dialog.getByText(/Lease ended/).waitFor();
  await p.keyboard.press("Escape");
  await button("Parking map", p).click();
  await button("Space " + space + " Available", p).waitFor();
  assert.deepEqual(errors, []);
  console.log("Monthly renewals, invoice isolation and lease release passed");
} catch (e) {
  console.error((await p.locator("body").innerText()).slice(-420));
  throw e;
} finally {
  await browser.close();
}
