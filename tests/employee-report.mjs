import { fictionalUrl } from "./fictional.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: process.env.BROWSER || "msedge",
});
try {
  const p = await browser.newPage();
  p.setDefaultTimeout(15000);
  const button = (name) => p.getByRole("button", { name, exact: true }).first();
  await p.goto(fictionalUrl, { timeout: 90000 });
  await button("Reports").click();
  await button("Employees").click();
  await p
    .getByRole("button", { name: /^Review / })
    .first()
    .click();
  await p.getByText("Logged actions", { exact: true }).waitFor();
  for (const width of [1280, 375]) {
    await p.setViewportSize({ width, height: 820 });
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  }
  await button("All employees").click();
  await button("Monthly").click();
  console.log("Employee report navigation and layout passed");
} finally {
  await browser.close();
}
