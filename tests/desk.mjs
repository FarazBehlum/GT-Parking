import { fictionalUrl } from "./fictional.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { formatInTimeZone } from "date-fns-tz";
const browser = await chromium.launch({
  channel: process.env.BROWSER || "msedge",
});
const page = await browser.newPage({
  viewport: { width: 390, height: 844 },
  hasTouch: true,
});
page.setDefaultTimeout(9000);
const dialog = page.getByRole("dialog");
const btn = (name, root = page) =>
  root.getByRole("button", { name, exact: typeof name === "string" }).first();
const input = (name) => page.locator('[name="' + name + '"]').first();
const stamp = String(Date.now());
const name = "Desk demo " + stamp;
const today = formatInTimeZone(new Date(), "America/New_York", "yyyy-MM-dd");
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
try {
  await page.goto(fictionalUrl, { timeout: 90000 });
  await page.getByText("Fictional demo").waitFor({ timeout: 45000 });
  await btn("Front desk").click();
  await btn(/^Shift notes/).click();
  await btn("Leave shift note").click();
  await input("note").fill("Shift " + stamp);
  await btn("Post note").click();
  const note = page.locator(".deskEntry").filter({ hasText: stamp });
  await note.waitFor();
  assert(await page.evaluate(() => document.body.scrollWidth <= 390));
  await btn("Mark done", note).click();
  await btn("Confirm done", note).click();
  await note.waitFor({ state: "hidden" });
  await btn(/^Waiting list/).click();
  await btn("Add to waiting list").click();
  await input("name").fill(name);
  await input("phone").fill("9545550196");
  await input("plate").fill("TEST96");
  await page.getByText("Check for a duplicate").waitFor();
  await input("phone").fill("555" + stamp.slice(-7));
  await input("plate").fill("D" + stamp.slice(-7));
  await input("departureDate").fill(today);
  await btn("Save request").click();
  const row = page.locator(".deskEntry").filter({ hasText: name });
  await btn("Check availability", row).click();
  await page.locator(".availableGrid button").last().click();
  assert.equal(await input("name").inputValue(), name);
  await btn("Reserve space", dialog).click();
  const ref = await dialog.locator(".confirmationNumber").innerText();
  await btn("Mark no-show", dialog).click();
  await input("reason").fill("Demo missed arrival");
  await btn("Mark no-show", dialog).click();
  await dialog.getByText(/Space .*No-show/).waitFor();
  await btn("Change log", dialog).click();
  await dialog.getByText("Marked no-show").waitFor();
  await page.keyboard.press("Escape");
  await btn("Front desk").click();
  await btn(/^Waiting list/).click();
  assert.equal(await row.count(), 0);
  await page.setViewportSize({ width: 1440, height: 900 });
  await btn("Activity").click();
  await btn(ref).click();
  await dialog.getByText(/Space .*No-show/).waitFor();
  assert.deepEqual(errors, []);
  console.log("Front desk mobile and desktop workflows passed");
} catch (e) {
  console.error((await page.locator("body").innerText()).slice(-390));
  throw e;
} finally {
  await browser.close();
}
