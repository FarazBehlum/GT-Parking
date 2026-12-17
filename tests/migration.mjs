import { fictionalUrl } from "./fictional.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import Papa from "papaparse";

const browser = await chromium.launch({
  channel: process.env.BROWSER || "msedge",
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(12000);
const button = (name) =>
  page.getByRole("button", { name, exact: true }).first();
const label = (name) =>
  ["Observed", "Show"].includes(name)
    ? page.getByRole("combobox", { name, exact: true })
    : page.getByLabel(name, { exact: true });
const fits = async () =>
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
const leaks = [];
page.on("request", (req) => {
  if ((req.url() + (req.postData() || "")).includes("LOCAL_ONLY_989"))
    leaks.push(req.method());
});
const url = fictionalUrl;
try {
  await page.goto(url, { timeout: 90000 });
  await button("Migration Center").click();
  await button("Try fictional data").click();
  assert.equal(await page.locator(".mcRow").count(), 130);
  await page.locator(".mcRow").nth(1).click();
  await label("Observed").selectOption("Temporarily away");
  await button("Approve check").click();
  await page.getByText("1 of 130 checked").waitFor();
  await page.locator(".mcRow").nth(4).click();
  await label("Observed").selectOption("Present");
  await page
    .getByPlaceholder("Required for a hold or discrepancy")
    .fill("LOCAL_ONLY_989");
  await label("Observed plate (optional)").fill("QA123");
  await page.getByText(/Plate differs/).waitFor();
  await button("Place on hold").click();
  await page.getByText("2 of 130 checked").waitFor();
  await fits();
  if (process.env.MC_SHOT) await page.screenshot({ path: process.env.MC_SHOT });
  const dl = page.waitForEvent("download");
  await button("Save review file").click();
  const saved = await readFile(await (await dl).path());
  assert.equal(JSON.parse(saved).checks.length, 2);
  await button("Close review").click();
  await page.setViewportSize({ width: 390, height: 844 });
  const upload = (name, buffer) =>
    label("Occupancy file").setInputFiles({
      name,
      buffer,
      mimeType: "text/plain",
    });
  await upload("saved.json", saved);
  await page.getByText("2 of 130 checked").waitFor();
  await label("Show").selectOption("On hold");
  assert.equal(await page.locator(".mcRow").count(), 1);
  await page.locator(".mcRow").first().click();
  await page.getByText(/Last check/).click();
  await page.getByText("LOCAL_ONLY_989", { exact: false }).first().waitFor();
  await fits();
  await button("Close review").click();
  const header = Array(28).fill("");
  Object.assign(header, {
    1: "Spot Number",
    2: "Status",
    3: "Customer Name",
    5: "Truck License Plate",
    6: "Trailer License Plate",
    7: "Check-in Date",
    8: "Check-out Date",
    15: "Stay ID",
    26: "Stay ID",
    27: "Spot Number",
  });
  const rows = [
    ...Array.from({ length: 5 }, () => [""]),
    header,
    ...Array.from({ length: 130 }, (_, i) => ["", String(i + 1), "Available"]),
  ];
  rows[6] = [
    "",
    "1",
    "Occupied",
    "LOCAL_ONLY_989, Fleet",
    "",
    "UNIT",
    "TAG",
    "01/03/2025",
  ];
  rows[7] = Array(34).fill("");
  Object.assign(rows[7], {
    1: "2",
    2: "Occupied",
    5: "OLD",
    7: "01/05/2025",
    15: "0001",
    26: "0001",
    27: "2",
    30: "NEW",
    32: "01/01/2025",
  });
  await upload("short.csv", Buffer.from(Papa.unparse(rows.slice(0, -1))));
  await page.getByText(/Expected each space/).waitFor();
  await upload("test.csv", Buffer.from(Papa.unparse(rows)));
  await page.getByText(/Private snapshot/).waitFor();
  await page.locator(".mcRow").first().click();
  await page.getByText(/Missing stay ID/).waitFor();
  await page.locator(".mcRow").nth(1).click();
  await page
    .getByText(/Vehicle differs from register.*Dates differ from register/)
    .waitFor();
  await label("Observed").selectOption("Present");
  assert.ok(await button("Approve check").isDisabled());
  await fits();
  await button("Close review").click();
  for (const role of ["staff", "manager"]) {
    await page.route("**/api/demo", async (route) => {
      const response = await route.fetch();
      const json = await response.json();
      if (json.data?.employees)
        json.data.employees.find((x) => x.id === json.data.me).role = role;
      return route.fulfill({ response, json });
    });
    await page.reload();
    await button("Parking map").waitFor();
    assert.equal(
      await page.getByRole("button", { name: "Migration Center" }).count(),
      0,
    );
    await page.unroute("**/api/demo");
  }
  assert.deepEqual(leaks, []);
  console.log(
    "Migration Center review, privacy, CSV validation, mobile resume and roles passed",
  );
} finally {
  await browser.close();
}
