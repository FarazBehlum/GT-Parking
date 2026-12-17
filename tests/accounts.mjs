import { fictionalUrl } from "./fictional.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: process.env.BROWSER || "msedge",
});
try {
  const page = await browser.newPage({
    viewport: { width: 1366, height: 870 },
  });
  page.setDefaultTimeout(12000);
  const dialog = page.getByRole("dialog");
  const button = (name, root = page) =>
    root.getByRole("button", { name, exact: true }).first();
  const input = (name) => dialog.locator('[name="' + name + '"]');
  const submit = () =>
    dialog
      .locator("form button[type=submit], form button:not([type])")
      .last()
      .click();
  const name = "Demo Fleet " + Date.now();
  await page.goto(fictionalUrl, { timeout: 90000 });
  await page.getByText("Fictional demo").waitFor({ timeout: 60000 });
  await button("Customers").click();
  await page.getByLabel("Account filter").selectOption("company");
  await button("Add customer").click();
  await input("name").fill(name);
  await input("company").check();
  await input("billingAddress").fill("123 Demo Way");
  await submit();
  await button("Add authorized driver").click();
  await input("name").fill("Sample Driver");
  await input("confirmed").check();
  await submit();
  await dialog.getByText("Sample Driver").first().waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  const fits = async () =>
    assert(
      await dialog.evaluate((el) =>
        [
          el,
          ...el.querySelectorAll(".groupFields,.accountTotals,.accountBar"),
        ].every((x) => x.scrollWidth <= x.clientWidth + 2),
      ),
    );
  await fits();
  await button("Group reservation").click();
  await input("bookingName").fill("Booking Contact");
  const grid = dialog.locator(".groupGrid");
  await grid.locator("button").first().waitFor();
  const available = await grid.locator("button").allTextContents();
  for (const space of available.slice(-2)) await button(space, grid).click();
  await fits();
  await button("Reserve 2 spaces").click();
  await dialog.getByText("2 reservations saved").waitFor();
  const stays = dialog.locator(".row");
  assert.equal(new Set(await stays.allTextContents()).size, 2);
  await stays.first().click();
  await dialog.getByText("Reservation name · Booking Contact").waitFor();
  await button("Check in", dialog).click();
  await dialog.locator("fieldset select").selectOption({ index: 1 });
  await submit();
  await dialog.getByText(/Driver at check-in Sample Driver/).waitFor();
  await button(name, dialog).click();
  assert.match(await dialog.locator(".accountTotals").innerText(), /\$60\.00/);
  await button("Revoke", dialog).click();
  await input("confirmed").check();
  await submit();
  await button("Authorize driver", dialog).waitFor();
  await fits();
  console.log("Company account, group reservation and mobile check-in passed");
} finally {
  await browser.close();
}
