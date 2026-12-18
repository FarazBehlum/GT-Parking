import { fictionalUrl } from "./fictional.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
// Run on a separate demo. The database tests verify each role with a distinct actor.
async function verifyShiftMenu(page, role) {
  const nav = page.getByRole("navigation", { name: "Main" });
  const button = (name, root = nav) =>
    root.getByRole("button", { name, exact: true });
  const head = page.locator("main h1").first();
  const manager = role === "manager";
  const groups = [
    ["Bookings", "Stays", "Calendar", "Monthly & leases"],
    ["Lot work", "Inspections", "Maintenance"],
    ["Office", "Expenses", "Reports", manager ? "Team" : "Dashboard"],
  ];
  const checkFit = async () =>
    assert(
      await nav.evaluate(
        (n) =>
          n.scrollWidth <= n.clientWidth + 1 &&
          [...n.querySelectorAll("button")]
            .filter((b) => b.offsetWidth)
            .every(
              (b) => b.offsetHeight >= 44 && b.scrollWidth <= b.clientWidth + 1,
            ),
      ),
    );
  // A role change keeps the open page when the new role allows it, so start
  // from the map with every menu group closed.
  await button("Parking map").click();
  assert.equal(await nav.getByRole("button").count(), manager ? 9 : 8);
  await checkFit();
  for (const [group, ...items] of groups) {
    await button(group).press("Enter");
    for (const name of items) {
      await button(name).click();
      assert.equal(
        await head.innerText(),
        name === "Maintenance" ? "Maintenance & incidents" : name,
      );
      assert.equal(await button(name).getAttribute("aria-current"), "page");
      await checkFit();
    }
  }
  await button("Parking map").click();
  for (const width of [900, 390, 320]) {
    await page.setViewportSize({ width, height: 760 });
    await checkFit();
    await button("More").press("Enter");
    const panel = page.getByRole("dialog", { name: "More pages" });
    await panel.waitFor();
    assert.equal(await button("Settings", panel).count(), 0);
    assert.equal(await button("Migration Center", panel).count(), 0);
    assert.equal(await button("Team", panel).count(), manager ? 1 : 0);
    assert.equal(
      await panel.locator("button[title]").count(),
      manager ? 11 : 10,
    );
    assert(await panel.evaluate((n) => n.scrollWidth <= n.clientWidth + 1));
    await page.keyboard.press("Escape");
    await panel.waitFor({ state: "detached" });
    assert(await button("More").evaluate((n) => n === document.activeElement));
    await button("More").click();
    await button("Payments", panel).click();
    await panel.waitFor({ state: "detached" });
    assert.equal(await head.innerText(), "Payments");
    await button("Parking map").click();
  }
  await page.setViewportSize({ width: 1366, height: 840 });
}
const browser = await chromium.launch({
  channel: process.env.BROWSER || "msedge",
});
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const btn = (name) => page.getByRole("button", { name, exact: true }).first();
const click = (name) => btn(name).click();
const fits = async () =>
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  );
page.setDefaultTimeout(18000);
try {
  await page.goto(fictionalUrl, { timeout: 90000 });
  await btn("Team").click({ timeout: 60000 });
  assert.equal(await btn("Edit Alex Demo").count(), 0);
  await fits();
  for (const role of ["manager", "disabled", "staff"]) {
    await click("Edit Sam Demo");
    await page.getByRole("combobox", { name: "Role" }).selectOption(role);
    await page.getByLabel("Reason for change").fill("Review " + role);
    if (role !== "staff") await page.getByRole("checkbox").check();
    await click(role === "disabled" ? "Disable access" : "Save access");
    await page.getByText(/access saved/).waitFor();
  }
  await click("Activity for Sam Demo");
  await page.getByRole("combobox", { name: "Category" }).selectOption("Access");
  await page.getByText("Review manager", { exact: true }).first().waitFor();
  await page.getByText("Review disabled", { exact: true }).first().waitFor();
  await fits();
  await click("Employees");
  await click("Edit Sam Demo");
  await click("Delete employee…");
  await page.getByLabel("Reason for deletion").waitFor();
  await fits();
  await click("Cancel");
  await click("Delete employee…");
  await page.getByLabel("Reason for deletion").fill("Duplicate account");
  await click("Delete permanently");
  assert.ok(
    await page.getByRole("checkbox").evaluate((c) => !c.validity.valid),
  );
  await page.getByRole("checkbox").check();
  await click("Delete permanently");
  await page.getByText(/Sam Demo .* deleted/).waitFor();
  assert.equal(await btn("Edit Sam Demo").count(), 0);
  await page.setViewportSize({ width: 1366, height: 840 });
  await fits();
  // Simulate a role change in the UI without exposing an impersonation feature.
  let role = "manager";
  await page.route("**/api/demo", async (route) => {
    if (route.request().postDataJSON().op !== "read") return route.continue();
    const response = await route.fetch();
    const json = await response.json();
    json.data.employees.find((e) => e.id === json.data.me).role = role;
    await route.fulfill({ response, json });
  });
  await click("Refresh");
  await btn("Settings").waitFor({ state: "detached" });
  await verifyShiftMenu(page, role);
  await click("Office");
  await click("Team");
  assert.equal(await btn("Grant access").count(), 0);
  await click("Payments");
  await btn("Adjust").waitFor();
  role = "staff";
  await click("Refresh");
  await btn("Adjust").waitFor({ state: "detached" });
  await verifyShiftMenu(page, role);
  await click("Payments");
  await btn("Daily close").waitFor();
  assert.equal(await btn("Adjust").count(), 0);
  await click("Office");
  await click("Reports");
  await btn("Export CSV").waitFor();
  console.log(
    "Team editing, access history, mobile layout and role controls passed",
  );
} finally {
  await browser.close();
}
