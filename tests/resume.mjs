import { fictionalUrl } from "./fictional.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";

// Quick actions in the space summary, reopening the same page and panel after a
// reload, and keeping an unfinished walk-in. Writes one fictional walk-in.
const browser = await chromium.launch({
  channel: process.env.BROWSER || "msedge",
  headless: true,
});
const key = "gt-parking-workspace";
try {
  const page = await browser.newPage({
    viewport: { width: 1366, height: 860 },
  });
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const click = (name, scope = page) =>
    scope.getByRole("button", { name, exact: true }).first().click();
  const dialog = page.locator("dialog.shade[open]");
  const heading = () => dialog.getByRole("heading", { level: 2 }).innerText();
  const reload = async () => {
    await page.reload({ timeout: 90000 });
    await page.locator("main#main h1").waitFor();
  };

  await page.goto(fictionalUrl, { timeout: 90000 });
  await page.getByRole("heading", { name: "Parking map" }).waitFor();

  // A reservation due today: check-in leads, then payment and dates.
  await click("Space 14 Reserved");
  const actions = dialog.getByRole("group", { name: /^Actions for CNF-/ });
  assert.deepEqual(await actions.getByRole("button").allInnerTexts(), [
    "Check in",
    "Record payment",
    "Edit dates",
  ]);
  assert.match(
    (await actions.getByRole("button").first().getAttribute("class")) || "",
    /primary/,
  );
  await click("Record payment", actions);
  assert.equal(await heading(), "Record payment");
  await dialog.getByLabel("Amount ($) *").waitFor();

  // A reload reopens the stay, not the payment form: it records the stay's
  // version when it opens, so older entries are not restored into it.
  await reload();
  assert.match(await heading(), /^Stay #\d+$/);
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "detached" });

  // A parked truck: the summary offers checkout or the price, never check-in.
  await click("Space 15 Due at exit");
  const parked = await dialog
    .getByRole("group", { name: /^Actions for CNF-/ })
    .getByRole("button")
    .allInnerTexts();
  assert.ok(
    parked.includes("Check out") || parked.includes("Set agreed price"),
    "Parked truck offers checkout",
  );
  assert.ok(!parked.includes("Check in"));
  await page.keyboard.press("Escape");

  // The same page comes back after a reload.
  await click("Customers");
  await page.getByRole("heading", { name: "Customers", level: 1 }).waitFor();
  await reload();
  assert.equal(await page.locator("main#main h1").innerText(), "Customers");
  await click("Parking map");

  // An unfinished walk-in, including fields that depend on other fields.
  await click("Space 12 Available");
  await click("Walk-in check-in", dialog);
  const tomorrow = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
  }).format(Date.now() + 86400000);
  await dialog
    .getByLabel("Name *", { exact: true })
    .fill("Restore Test Driver");
  await dialog.getByLabel("Create a fleet account").check();
  await dialog
    .getByLabel("Company name *", { exact: true })
    .fill("Restore Fleet LLC");
  await dialog.getByLabel("Phone", { exact: true }).fill("954-555-0199");
  await dialog.getByLabel("Truck plate", { exact: true }).fill("RESTORE1");
  await dialog.getByLabel("Rate plan").selectOption("standard");
  await dialog.getByLabel(/^Departure date/).fill(tomorrow);
  await reload();
  assert.equal(await heading(), "Walk-in check-in");
  await dialog
    .getByRole("status")
    .filter({ hasText: "Restored what you entered" })
    .waitFor();
  assert.equal(
    await dialog.getByLabel("Name *", { exact: true }).inputValue(),
    "Restore Test Driver",
  );
  assert.ok(await dialog.getByLabel("Create a fleet account").isChecked());
  assert.equal(
    await dialog.getByLabel("Company name *", { exact: true }).inputValue(),
    "Restore Fleet LLC",
  );
  assert.equal(
    await dialog.getByLabel("Truck plate", { exact: true }).inputValue(),
    "RESTORE1",
  );
  assert.equal(await dialog.getByLabel("Rate plan").inputValue(), "standard");
  assert.equal(
    await dialog.getByLabel(/^Departure date/).inputValue(),
    tomorrow,
  );
  await dialog.getByText("1 day × $30.00").waitFor();

  // Start over clears the restored entries.
  await click("Start over", dialog);
  assert.equal(
    await dialog.getByLabel("Name *", { exact: true }).inputValue(),
    "",
  );
  assert.equal(
    await dialog.getByRole("status").filter({ hasText: "Restored" }).count(),
    0,
  );

  // A save that may already have been recorded is never reopened as a form.
  await dialog.getByLabel("Name *", { exact: true }).fill("Maybe Sent");
  await page.evaluate((k) => {
    const saved = JSON.parse(sessionStorage.getItem(k));
    sessionStorage.setItem(k, JSON.stringify({ ...saved, sending: true }));
  }, key);
  await reload();
  assert.equal(await heading(), "Space 12");

  // Another employee in this tab never sees these entries.
  await click("Walk-in check-in", dialog);
  await dialog.getByLabel("Name *", { exact: true }).fill("Not Yours");
  await page.evaluate((k) => {
    const saved = JSON.parse(sessionStorage.getItem(k));
    sessionStorage.setItem(k, JSON.stringify({ ...saved, who: "someone" }));
  }, key);
  await reload();
  assert.equal(await dialog.count(), 0);
  assert.equal(await page.locator("main#main h1").innerText(), "Parking map");
  const kept = await page.evaluate((k) => sessionStorage.getItem(k), key);
  assert.ok(!kept.includes("Not Yours"), "Their entries were discarded");

  // After a completed walk-in, a reload shows the new stay.
  await click("Space 12 Available");
  await click("Walk-in check-in", dialog);
  await dialog
    .getByLabel("Name *", { exact: true })
    .fill("Restore Test Driver");
  await dialog.getByLabel("Truck plate", { exact: true }).fill("RESTORE2");
  await dialog.getByLabel(/^Departure date/).fill(tomorrow);
  await dialog
    .locator("form")
    .getByRole("button", { name: "Walk-in check-in", exact: true })
    .click();
  await dialog.getByRole("heading", { name: /^Stay #\d+$/ }).waitFor();
  const stay = await heading();
  await reload();
  assert.equal(await heading(), stay);
  await page.keyboard.press("Escape");

  // Phone: the quick actions are full touch targets and fit the panel.
  await page.setViewportSize({ width: 390, height: 844 });
  await click("Space 14 Reserved");
  const group = dialog.getByRole("group", { name: /^Actions for CNF-/ });
  for (const button of await group.getByRole("button").all())
    assert.ok((await button.boundingBox()).height >= 44, "Touch target");
  assert.ok(
    await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth),
    "Space summary fits a phone",
  );
  // Keyboard: the first quick action is reachable with Tab.
  await page.keyboard.press("Tab");
  for (let i = 0; i < 6; i++) {
    if (
      await group
        .getByRole("button")
        .first()
        .evaluate((b) => b === document.activeElement)
    )
      break;
    await page.keyboard.press("Tab");
  }
  assert.ok(
    await group
      .getByRole("button")
      .first()
      .evaluate((b) => b === document.activeElement),
    "Check in is reachable by keyboard",
  );
  assert.deepEqual(errors, []);
  console.log("Quick actions, page restore and unfinished walk-ins passed");
} finally {
  await browser.close();
}
