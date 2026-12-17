// Run against the local staging UI with dedicated test identities only.
// Never use production credentials or a service key in this test.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
assert.ok(
  url &&
    key?.startsWith("sb_publishable_") &&
    process.env.NEXT_PUBLIC_DEMO === "false",
);
const settings = await fetch(url + "/auth/v1/settings", {
  headers: { apikey: key },
});
assert.equal((await settings.json()).disable_signup, true);
const browser = await chromium.launch({
  channel: process.env.BROWSER || "msedge",
});
try {
  for (const role of ["staff", "manager", "admin", "disabled"]) {
    const email = process.env["QA_" + role.toUpperCase() + "_EMAIL"];
    const password = process.env["QA_" + role.toUpperCase() + "_PASSWORD"];
    assert.ok(email && password, "Missing temporary test identity for " + role);
    const page = await browser.newPage({
      viewport:
        role === "staff"
          ? { width: 390, height: 844 }
          : { width: 1320, height: 800 },
    });
    page.setDefaultTimeout(16000);
    await page.goto("http://127.0.0.1:3002/", { timeout: 90000 });
    const button = (name) =>
      page.getByRole("button", { name, exact: true }).first();
    await page.getByLabel("Employee email").fill(email);
    await page.getByLabel("Password").fill(password);
    const login = page.waitForResponse(
      (r) =>
        r.url().startsWith(url + "/auth/v1/token") &&
        r.request().method() === "POST",
    );
    await button("Sign in").click();
    const response = await login;
    assert.equal(response.status(), 200, role + " password sign-in failed");
    const { access_token } = await response.json();
    const api = createClient(url, key, {
      accessToken: async () => access_token,
    });
    const rpc = (name, op, p = {}) => api.rpc(name, { op, p });
    if (role === "admin" || role === "manager") {
      await page.getByText("Two-step verification").waitFor();
      assert.ok((await rpc("parking", "read")).error);
      await page.close();
      console.log(role + " second factor required");
      continue;
    }
    if (role !== "disabled") await button("Parking map").waitFor();
    const result = await rpc("parking", "read");
    if (role === "disabled") {
      assert.match(result.error?.message || "", /employee not approved/i);
      await page
        .getByRole("alert")
        .filter({ hasText: "Employee access required" })
        .waitFor();
      assert.equal(await button("Parking map").count(), 0);
      for (const [name, op] of [
        ["lot_reports", "reportRead"],
        ["inspect_lot", "inspectionRead"],
        ["lot_performance", "performance"],
      ]) {
        assert.ok((await rpc(name, op)).error);
      }
    } else {
      assert.equal(result.error?.message, undefined);
      assert.equal(result.data.spaces.length, 130);
      assert.equal(
        result.data.employees.find((e) => e.id === result.data.me).role,
        role,
      );
      await button("Parking map").waitFor();
      if (role !== "admin")
        await button(role === "staff" ? "More" : "Office").click();
      assert.equal(await button("Team").count(), role === "staff" ? 0 : 1);
      assert.equal(await button("Settings").count(), role === "admin" ? 1 : 0);
      assert.ok(
        (await api.from("employees").select("id")).error,
        "Direct table read must be denied",
      );
      await button("Reports").click();
      await button("Export CSV").waitFor();
      if (role !== "staff") {
        await button("Team").click();
        await button("Activity").click();
        await page.getByRole("combobox", { name: "Category" }).waitFor();
        assert.equal(
          await page
            .locator("option")
            .filter({ hasText: /^Access$/ })
            .count(),
          role === "admin" ? 1 : 0,
        );
      } else {
        const today = new Date().toISOString().slice(0, 10);
        assert.ok(
          (
            await rpc("team_activity", "teamActivity", {
              from: today,
              to: today,
            })
          ).error,
        );
      }
      await button("Sign out").click();
      await button("Sign in").waitFor();
    }
    await page.close();
    console.log(role + " staging sign-in and permissions passed");
  }
} finally {
  await browser.close();
}
