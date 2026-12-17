import { fictionalUrl } from "./fictional.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: process.env.BROWSER || "msedge",
  headless: true,
});
try {
  const p = await browser.newPage({ viewport: { width: 1366, height: 870 } });
  p.setDefaultTimeout(10000);
  const button = (name) => p.getByRole("button", { name, exact: true });
  const click = (name) => button(name).first().click();
  const dialog = p.getByRole("dialog");
  const input = (name) => dialog.locator("[name=" + name + "]");
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(fictionalUrl, { timeout: 90000 });
  await p.getByText("Fictional demo").waitFor();
  await click("Calendar");
  assert.equal(await p.locator(".calScroll tbody tr").count(), 130);
  await p.getByLabel("Calendar filter").selectOption("blocked");
  assert.equal(await p.locator(".calOpen").count(), 0);
  await p.getByLabel("Calendar filter").selectOption("all");
  await p.getByLabel("Calendar duration").selectOption("14");
  await p.getByLabel("Calendar start date").fill("2037-02-02");
  const start = button("Open space 2 on 2037-02-02");
  await start.focus();
  await p.keyboard.press("ArrowRight");
  assert(
    await button("Open space 2 on 2037-02-03").evaluate(
      (el) => el === document.activeElement,
    ),
  );
  await start.press("Enter");
  await click("Open space 2 on 2037-02-04");
  await click("Reserve");
  assert.equal(await input("departure").inputValue(), "2037-02-04");
  assert.equal(await input("price").inputValue(), "60");
  await input("name").fill("Calendar demo");
  await input("companyName").fill("Demo Freight LLC");
  await input("plate").fill("CALTEST");
  await click("Reserve space");
  const ref = await dialog.locator(".confirmationNumber").innerText();
  await dialog.getByText("Company · Demo Freight LLC").waitFor();
  await click("Invoices & receipts");
  await dialog.locator(".docPreview img").waitFor();
  assert.match(
    await dialog.locator(".docTools h3").innerText(),
    /Calendar demo · Demo Freight LLC/,
  );
  await click("Close");
  await p
    .locator(".calStay")
    .filter({ hasText: "Demo Freight LLC" })
    .first()
    .click();
  await click("Close");
  const bar = p
    .locator(".calStay")
    .filter({ hasText: "Calendar demo" })
    .first();
  assert.equal(await bar.evaluate((el) => el.parentElement.colSpan), 3);
  await click("Open space 2 on 2037-02-05");
  await p.locator(".calPick [type=date]").first().fill("2037-02-04");
  assert(await button("Reserve").isDisabled());
  await click("Clear dates");
  await p.setViewportSize({ width: 390, height: 844 });
  assert(await p.evaluate(() => document.body.scrollWidth <= 390));
  await bar.click();
  await click("Edit reservation");
  assert.equal(await input("companyName").inputValue(), "Demo Freight LLC");
  await input("companyName").fill("");
  await input("notes").fill("Gate desk test");
  await input("terms").selectOption("advance");
  await input("ratePlan").selectOption("credit");
  assert.equal(await input("price").inputValue(), "62");
  await click("Save changes");
  assert(await input("reason").evaluate((el) => el.validity.valueMissing));
  await input("reason").fill("Card requested");
  await click("Save changes");
  await dialog.getByText(/Agreed \$62.00/).waitFor();
  assert.equal(await dialog.locator(".confirmationNumber").innerText(), ref);
  await click("Change log");
  const latest = dialog.locator(".stayLog li").first();
  await latest.getByText("Reservation edited").waitFor();
  const text = await latest.innerText();
  for (const part of [
    "Alex Demo",
    "Demo Freight LLC",
    "Card requested",
    "Gate desk test",
    "$60.00",
    "$62.00",
    "Advance",
  ])
    assert(text.includes(part), part);
  assert.equal(await dialog.locator(".stayLog li").count(), 2);
  await click("Back to stay");
  await click("Calendar demo");
  await click("Edit profile");
  await input("name").fill("Calendar profile");
  await click("Save changes");
  await click("Edit vehicle");
  await input("plate").fill("CALUPDATE");
  await click("Save changes");
  await dialog
    .getByText(/CALUPDATE/)
    .first()
    .waitFor();
  await click("Close");
  await p.getByRole("searchbox", { name: /Search by confirmation/ }).fill(ref);
  await p.locator('[aria-label="Confirmation lookup"] .row').click();
  await click("Change log");
  await dialog.getByText("Vehicle profile corrected").waitFor();
  await dialog.getByText("Customer profile corrected").waitFor();
  assert.equal(
    await dialog
      .locator(".stayLog dt")
      .filter({ hasText: /^Company$/ })
      .count(),
    0,
  );
  await click("Back to stay");
  await click("Cancel reservation");
  await input("reason").fill("End calendar test");
  await click("Cancel reservation");
  await dialog
    .getByText(/cancelled/)
    .first()
    .waitFor();
  await click("Change log");
  await dialog.getByText("Reservation cancelled").waitFor();
  assert.deepEqual(errors, []);
  console.log("Calendar, editing, profiles and change log checks passed");
} finally {
  await browser.close();
}
