// Returning from Square, and coming back to an unfinished checkout. Runs the customer checkout with
// placeholder settings on loopback and answers every booking request itself,
// so it never reaches Square or a database. BUILT=1 uses an existing build made
// with the same public settings, which is faster than the development server.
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
    ...(process.env.BUILT ? ["start"] : ["dev", "--webpack"]),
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
  const hold = {
    arrival: "2036-01-01",
    departure: "2036-01-03",
    plan: "daily",
    cents: 20000,
    expires: new Date(Date.now() + 600000).toISOString(),
  };
  const square = "https://square.link/u/fictional";
  const payLink = (page) =>
    page.getByRole("link", { name: "Continue to payment" });
  const startOver = (page) => page.getByRole("button", { name: "Start over" });
  const heading = (page, name) =>
    page.getByRole("heading", { name, level: 1 }).waitFor();
  const visit = async (width, stored, handler, path = "/book") => {
    const context = await browser.newContext({
      viewport: { width, height: 850 },
    });
    const page = await context.newPage();
    page.setDefaultTimeout(25000);
    await page.route("**/book/api", (route) =>
      handler(route, route.request().postDataJSON()),
    );
    if (stored) {
      await page.goto(base + "/book/preview", { timeout: 90000 });
      await page.evaluate(
        ([t, l]) => {
          sessionStorage.setItem("gt-online-checkout", t);
          sessionStorage.setItem("gt-online-link", l);
        },
        [token, square],
      );
    }
    await page.goto(base + path, { timeout: 90000 });
    // The form is on screen before React runs. Acting earlier submits it as a
    // plain form, or changes the address before the page has read it.
    await page.waitForFunction(() => {
      const heading = document.querySelector(".gtBook h1");
      return (
        heading && Object.keys(heading).some((key) => key.startsWith("__react"))
      );
    });
    await page.evaluate(
      () =>
        new Promise((done) => setTimeout(() => requestAnimationFrame(done))),
    );
    return page;
  };
  const fits = async (page) =>
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "The page fits its width",
    );
  const submit = async (page) => {
    await page.getByRole("button", { name: /Check availability/ }).click();
    await page.getByLabel("Full name").fill("Alex Driver");
    await page.getByLabel("Mobile phone").fill("954-555-0142");
    await page.getByLabel("Email address").fill("alex@example.com");
    await page.getByLabel("License plate").fill("DEMO-42");
    await page
      .getByLabel(/My space is confirmed only after payment is verified\./)
      .check();
    await page.getByRole("button", { name: "Continue to Square" }).click();
  };

  // Payment is offered only after a check says the booking is still unpaid.
  const unverified = async (width) => {
    let answer;
    const gate = new Promise((done) => (answer = done));
    const paid = await visit(width, true, async (route) => {
      await gate;
      await route.fulfill({
        json: { ...hold, state: "confirmed", rental: 42 },
      });
    });
    await heading(paid, "Checking your payment");
    assert.equal(await payLink(paid).count(), 0);
    assert.equal(await startOver(paid).count(), 0);
    assert.equal(await paid.getByText("Total due").count(), 0);
    answer();
    await paid.getByText("CNF-000042").waitFor();

    let working = false;
    const down = await visit(width, true, (route) =>
      working
        ? route.fulfill({ json: { ...hold, state: "pending" } })
        : route.fulfill({ status: 503, json: { error: "Unavailable" } }),
    );
    await down.getByText(/We can’t check your payment right now/).waitFor();
    assert.equal(await payLink(down).count(), 0);
    await startOver(down).waitFor();
    working = true;
    await payLink(down).waitFor();
    await heading(down, "Finish your payment");
    assert.equal(await payLink(down).getAttribute("href"), square);
    await fits(down);

    // Pressing Back from Square can restore this page as it was. Check again.
    working = false;
    await down.evaluate(() =>
      dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })),
    );
    await heading(down, "Checking your payment");
    assert.equal(await payLink(down).count(), 0);
  };

  // A reload during the checkout request can still find and release its hold.
  const interrupted = async (width) => {
    let held = "",
      lookups = 0,
      tries = 0;
    const page = await visit(width, false, (route, q) => {
      if (q.op === "availability")
        return route.fulfill({
          json: { state: "available", cents: q.cents },
        });
      if (q.op === "checkout") {
        tries++;
        if (held)
          return route.fulfill({ status: 409, json: { error: "Duplicate" } });
        held = q.token;
        if (tries > 1) return route.fulfill({ json: { url: square, ...hold } });
        return; // The reply never arrives.
      }
      if (q.op === "cancel") {
        assert.equal(q.token, held);
        held = "";
        return route.fulfill({ json: { state: "released" } });
      }
      assert.equal(q.token, held);
      // The first lookup can arrive before the hold is saved.
      return route.fulfill({
        json:
          ++lookups > 1 ? { ...hold, state: "pending" } : { state: "unknown" },
      });
    });
    await submit(page);
    await page.getByText("Preparing checkout…").waitFor();
    await page.waitForTimeout(300);
    await page.reload();
    await heading(page, "Finish your booking");
    await page.getByText(/Your checkout was interrupted/).waitFor();
    assert.equal(await payLink(page).count(), 0);
    await fits(page);
    if (process.env.SHOTS)
      await page.screenshot({
        path: join(process.env.SHOTS, "interrupted-" + width + ".png"),
      });
    await startOver(page).focus();
    await page.keyboard.press("Enter");
    await heading(page, "When are you parking?");
    assert.equal(held, "");
    await page.route("https://square.link/**", (route) =>
      route.fulfill({ contentType: "text/html", body: "Square" }),
    );
    await submit(page);
    await page.waitForURL(square);
    assert.equal(tries, 2);
  };

  // A request that never reached the server returns to the dates.
  const neverSent = async (width) => {
    const page = await visit(width, true, (route) =>
      route.fulfill({ json: { state: "unknown" } }),
    );
    await heading(page, "When are you parking?");
    await page.getByText(/no space is being held/).waitFor();
    assert.equal(
      await page.evaluate(() => sessionStorage.getItem("gt-online-checkout")),
      null,
    );
  };

  // Restarting from a return address must not look like a paid return later.
  const restarted = async (width) => {
    const page = await visit(width, false, (route, q) => {
      if (q.op === "availability")
        return route.fulfill({
          json: { state: "available", cents: q.cents },
        });
      if (q.op === "checkout") return;
      return route.fulfill({ json: { ...hold, state: "pending" } });
    });
    await page.evaluate(() => history.replaceState(null, "", "/book?return=1"));
    await submit(page);
    await page.getByText("Preparing checkout…").waitFor();
    await page.reload();
    await heading(page, "Finish your booking");
  };

  await Promise.all(
    [1366, 390].flatMap((width) =>
      [unverified, interrupted, neverSent, restarted].map((test) =>
        test(width).catch((error) => {
          throw Error(test.name + " at " + width + ": " + error.message);
        }),
      ),
    ),
  );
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
  console.log(
    "Returning from Square and unfinished checkouts passed at both widths",
  );
} finally {
  await browser?.close();
  if (process.platform === "win32" && server.exitCode === null)
    execFileSync("taskkill", ["/pid", String(server.pid), "/t", "/f"], {
      stdio: "ignore",
    });
  else server.kill();
  rmSync(secrets, { recursive: true, force: true });
}
