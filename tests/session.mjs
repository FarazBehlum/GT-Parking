import { fictionalUrl } from "./fictional.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";

// Hosted sign-in timing: the warning before an automatic sign-out, Stay signed
// in, keeping an unfinished walk-in through a sign-out, the 12-hour limit and
// Sign out clearing saved entries. Start `npm run qa:demo` and
// `npm run qa:hosted` first. This test answers the hosted server's Supabase
// requests itself and blocks every real Supabase address, so no project,
// account or key is used. Lot data comes from the fictional demo.
const hostedUrl = "http://127.0.0.1:3198";
const fakeSupabase = "https://hosted-qa.supabase.invalid";
const browser = await chromium.launch({
  channel: process.env.BROWSER || "msedge",
  headless: true,
});
try {
  const context = await browser.newContext({
    viewport: { width: 1366, height: 860 },
  });
  await context.route(/supabase\.(co|com|in|net)/, (route) => route.abort());
  const calls = [];
  let expires = () => Date.now() + 12 * 3600_000;
  const token =
    "e30." +
    Buffer.from(JSON.stringify({ sub: "qa", exp: 4102444800 })).toString(
      "base64url",
    ) +
    ".qa";
  const user = {
    id: "00000000-0000-4000-8000-0000000000aa",
    aud: "authenticated",
    role: "authenticated",
    email: "qa.staff@example.test",
    app_metadata: {},
    user_metadata: {},
    created_at: "2026-01-01T00:00:00Z",
  };
  await context.route(fakeSupabase + "/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const json = (body, status = 200) =>
      route.fulfill({
        status,
        contentType: "application/json",
        body: JSON.stringify(body),
      });
    if (path === "/auth/v1/token")
      return json({
        access_token: token,
        token_type: "bearer",
        expires_in: 86400,
        expires_at: Math.floor(Date.now() / 1000) + 86400,
        refresh_token: "qa-refresh",
        user,
      });
    if (path === "/auth/v1/logout") return route.fulfill({ status: 204 });
    if (path === "/auth/v1/user") return json(user);
    const rpc = path.match(/^\/rest\/v1\/rpc\/(\w+)$/)?.[1];
    if (rpc === "employee_session") {
      const { action } = request.postDataJSON();
      calls.push(action);
      return json(
        action === "status"
          ? { mfa: false }
          : { expires: new Date(expires()).toISOString() },
      );
    }
    if (rpc) {
      const result = await (
        await fetch(fictionalUrl + "/api/demo", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: request.postData(),
        })
      ).json();
      return result.error
        ? json({ message: result.error, code: "P0001" }, 400)
        : json(result.data);
    }
    return route.fulfill({ status: 404 });
  });

  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.clock.install();
  const click = (name, scope = page) =>
    scope.getByRole("button", { name, exact: true }).first().click();
  const shade = page.locator("dialog.shade[open]");
  const warning = page.getByRole("alertdialog");
  async function signIn() {
    await page.getByLabel("Employee email").fill(user.email);
    await page.getByLabel("Password").fill("A fictional QA passphrase");
    await click("Sign in");
    await page.locator("main#main h1").waitFor();
  }

  await page.goto(hostedUrl, { timeout: 90000 });
  await signIn();
  assert.equal(await page.locator("main#main h1").innerText(), "Parking map");

  // Start a walk-in and leave it unfinished.
  await click("Space 16 Available");
  await click("Walk-in check-in", shade);
  await shade.getByLabel("Name *", { exact: true }).fill("Idle Driver");
  await shade.getByLabel("Truck plate", { exact: true }).fill("IDLE1");

  // Forty quiet minutes bring the warning, with focus on Stay signed in.
  await page.clock.fastForward("40:02");
  await warning.waitFor();
  assert.match(await warning.innerText(), /Signing out soon/);
  assert.match(await warning.innerText(), /signs you out in 4:\d\d\./);
  assert.equal(
    await page.evaluate(() => document.activeElement?.textContent),
    "Stay signed in",
  );
  const touches = calls.filter((c) => c === "touch").length;
  await click("Stay signed in", warning);
  await warning.waitFor({ state: "detached" });
  assert.equal(calls.filter((c) => c === "touch").length, touches + 1);
  assert.equal(
    await shade.getByLabel("Name *", { exact: true }).inputValue(),
    "Idle Driver",
  );

  // Escape also keeps the session.
  await page.clock.fastForward("40:02");
  await warning.waitFor();
  await page.keyboard.press("Escape");
  await warning.waitFor({ state: "detached" });

  // With no answer, the session ends at 45 minutes.
  await page.clock.fastForward("40:02");
  await warning.waitFor();
  await page.clock.fastForward("05:01");
  await page.getByText("Session ended. Sign in again.").waitFor();
  assert.ok(calls.includes("lock"), "The server session is locked");

  // Signing back in reopens the unfinished walk-in.
  await signIn();
  await shade.getByRole("heading", { name: "Walk-in check-in" }).waitFor();
  await shade
    .getByRole("status")
    .filter({ hasText: "Restored what you entered" })
    .waitFor();
  assert.equal(
    await shade.getByLabel("Name *", { exact: true }).inputValue(),
    "Idle Driver",
  );
  assert.equal(
    await shade.getByLabel("Truck plate", { exact: true }).inputValue(),
    "IDLE1",
  );

  // Signing out from the warning clears saved entries.
  await page.keyboard.press("Escape");
  await click("Space 16 Available");
  await click("Walk-in check-in", shade);
  await shade.getByLabel("Name *", { exact: true }).fill("Signed Out Driver");
  await page.clock.fastForward("40:02");
  await warning.waitFor();
  await click("Sign out now", warning);
  await page.getByLabel("Employee email").waitFor();
  assert.equal(
    await page.evaluate(() => sessionStorage.getItem("gt-parking-workspace")),
    null,
  );

  // The fixed 12-hour sign-in: a warning that can be acknowledged once.
  // The page clock runs ahead of this process after the jumps above.
  const pageNow = await page.evaluate(() => Date.now());
  expires = () => pageNow + 4.5 * 60_000;
  await signIn();
  assert.equal(await shade.count(), 0, "Nothing reopened after Sign out");
  await page.clock.fastForward("00:02");
  await warning.waitFor();
  assert.match(await warning.innerText(), /Sign-in ends soon/);
  assert.match(await warning.innerText(), /Sign-ins last 12 hours/);
  await click("OK", warning);
  await warning.waitFor({ state: "detached" });
  await page.clock.fastForward("00:05");
  assert.equal(await warning.count(), 0, "Acknowledged once");
  await page.clock.fastForward("04:30");
  await page.getByText("Session ended. Sign in again.").waitFor();

  // Phone: the warning fits and its buttons are full touch targets.
  expires = () => Date.now() + 12 * 3600_000;
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn();
  await page.clock.fastForward("40:02");
  await warning.waitFor();
  for (const button of await warning.getByRole("button").all())
    assert.ok((await button.boundingBox()).height >= 44, "Touch target");
  const box = await warning.boundingBox();
  assert.ok(box.x >= 0 && box.x + box.width <= 390, "Warning fits a phone");
  await click("Stay signed in", warning);
  await warning.waitFor({ state: "detached" });

  // The header Sign out also clears what was saved for this tab.
  await click("Customers");
  await page
    .locator("header")
    .getByRole("button", { name: "Sign out" })
    .click();
  await page.getByLabel("Employee email").waitFor();
  assert.equal(
    await page.evaluate(() => sessionStorage.getItem("gt-parking-workspace")),
    null,
  );

  assert.deepEqual(errors, []);
  console.log(
    "Sign-out warning, Stay signed in, kept entries and Sign out passed",
  );
} finally {
  await browser.close();
}
