// Returning from Square after the hold ends. Runs the customer checkout with
// placeholder settings on loopback and answers every booking request itself,
// so it never reaches Square or a database.
import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { chromium } from "playwright";

const port = process.env.PORT || "3196";
const base = "http://127.0.0.1:" + port;
const secrets = mkdtempSync(join(tmpdir(), "gt-checkout-"));
for (const name of [
  "production-token",
  "production-location",
  "booking-cron",
  "booking-db-password",
])
  writeFileSync(join(secrets, name), "fictional-".repeat(5));
writeFileSync(join(secrets, "ca.crt"), "-----BEGIN CERTIFICATE-----");
const server = spawn(
  process.execPath,
  [
    "node_modules/next/dist/bin/next",
    "dev",
    "--webpack",
    "-H",
    "127.0.0.1",
    "-p",
    port,
  ],
  {
    stdio: "ignore",
    env: {
      ...process.env,
      NEXT_PUBLIC_DEMO: "false",
      NEXT_PUBLIC_LOCAL_TRIAL: "false",
      NEXT_PUBLIC_SUPABASE_URL: "https://aaaaaaaaaaaaaaaaaaaa.supabase.co",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
      GT_BOOKING_MODE: "production",
      GT_BOOKING_ORIGIN: "https://booking.example.invalid",
      GT_BOOKING_ACTOR_ID: "11111111-1111-4111-8111-111111111111",
      GT_BOOKING_DB_CA: join(secrets, "ca.crt"),
      CREDENTIALS_DIRECTORY: secrets,
    },
  },
);
let browser;
try {
  for (let i = 0; ; i++) {
    assert.equal(server.exitCode, null, "The test server stopped");
    if (
      await fetch(base + "/book").then(
        (r) => r.ok,
        () => false,
      )
    )
      break;
    assert(i < 90, "The test server did not start");
    await new Promise((r) => setTimeout(r, 1000));
  }
  browser = await chromium.launch({ channel: process.env.BROWSER || "msedge" });
  const token = "11111111-1111-4111-8111-111111111111";
  const open = async (width, path, reply) => {
    const context = await browser.newContext({
      viewport: { width, height: 850 },
    });
    await context.addInitScript(
      (value) => sessionStorage.setItem("gt-online-checkout", value),
      token,
    );
    const page = await context.newPage();
    let calls = 0;
    await page.route("**/book/api", (route) => {
      calls++;
      return route.fulfill({
        json: {
          arrival: "2036-01-01",
          departure: "2036-01-03",
          plan: "daily",
          cents: 6000,
          expires: new Date(Date.now() - 5000).toISOString(),
          ...reply(calls),
        },
      });
    });
    await page.goto(base + path, { timeout: 90000 });
    return { page, calls: () => calls };
  };
  await Promise.all(
    [1366, 390].map(async (width) => {
      // Paid just before the hold ended. The notification is a little late.
      const paid = await open(width, "/book?return=1", (n) =>
        n < 3 ? { state: "expired" } : { state: "confirmed", rental: 42 },
      );
      await paid.page.getByText("CNF-000042").waitFor({ timeout: 25000 });
      assert.equal(paid.calls() >= 3, true);
      await paid.page.getByText(/Take a screenshot of this page now/).waitFor();
      // Leaving Square without paying still ends with the hold.
      const left = await open(width, "/book", () => ({ state: "expired" }));
      await left.page
        .getByRole("heading", { name: "Checkout time ended" })
        .waitFor({ timeout: 25000 });
      await left.page.getByRole("button", { name: "Start over" }).waitFor();
    }),
  );
  console.log("Return from Square after the hold ended passed at both widths");
} finally {
  await browser?.close();
  if (process.platform === "win32" && server.exitCode === null)
    execFileSync("taskkill", ["/pid", String(server.pid), "/t", "/f"], {
      stdio: "ignore",
    });
  else server.kill();
  rmSync(secrets, { recursive: true, force: true });
}
