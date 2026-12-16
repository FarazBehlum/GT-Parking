import { chromium } from "playwright";
import assert from "node:assert/strict";
// Run on a separate demo. The database tests verify each role with a distinct actor.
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
  await page.goto("http://127.0.0.1:3002", { timeout: 90000 });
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
  await click("Team");
  assert.equal(await btn("Grant access").count(), 0);
  await click("Payments");
  await btn("Adjust").waitFor();
  role = "staff";
  await click("Refresh");
  await btn("Team").waitFor({ state: "detached" });
  await click("Payments");
  await btn("Daily close").waitFor();
  assert.equal(await btn("Adjust").count(), 0);
  await click("Reports");
  await btn("Export CSV").waitFor();
  console.log(
    "Team editing, access history, mobile layout and role controls passed",
  );
} finally {
  await browser.close();
}
