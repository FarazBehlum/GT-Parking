import { fictionalUrl } from "./fictional.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";

// A dropped connection must not close the staff screen or lose what is being
// typed, while a refusal from the server still must. Start `npm run qa:demo`
// and `npm run qa:hosted` first. Like tests/session.mjs, this answers the
// hosted server's Supabase requests itself, so no project, account or key is
// used. Lot data comes from the fictional demo.
const hostedUrl = "http://127.0.0.1:3198";
const fakeSupabase = "https://hosted-qa.supabase.invalid";
const browser = await chromium.launch({
  channel: process.env.BROWSER || "msedge",
  headless: true,
});
const user = {
  id: "00000000-0000-4000-8000-0000000000aa",
  aud: "authenticated",
  role: "authenticated",
  email: "qa.staff@example.test",
  app_metadata: {},
  user_metadata: {},
  created_at: "2026-01-01T00:00:00Z",
};
const token =
  "e30." +
  Buffer.from(JSON.stringify({ sub: "qa", exp: 4102444800 })).toString(
    "base64url",
  ) +
  ".qa";
const demo = async (body) =>
  (
    await fetch(fictionalUrl + "/api/demo", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
    })
  ).json();

try {
  const lot = (await demo(JSON.stringify({ op: "read", p: {} }))).data;
  const paid = (r) =>
    lot.payments
      .filter((p) => p.rental === r.id)
      .reduce((sum, p) => sum + +p.amount, 0);
  const stay = lot.rentals.find(
    (r) => r.state === "active" && !r.lease_type && +r.price > paid(r),
  );
  assert.ok(stay, "The fictional lot has a stay with a balance");

  for (const [width, height] of [
    [390, 844],
    [1366, 860],
  ]) {
    const context = await browser.newContext({ viewport: { width, height } });
    await context.route(/supabase\.(co|com|in|net)/, (route) => route.abort());
    // "up", "down" (no reply), "fault" (server error) or "refused".
    let server = "up";
    const calls = [];
    await context.route(fakeSupabase + "/**", async (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      const json = (body, status = 200) =>
        route.fulfill({
          status,
          contentType: "application/json",
          body: JSON.stringify(body),
        });
      if (server === "down") return route.abort("internetdisconnected");
      if (server === "fault") return json({ message: "Unavailable" }, 503);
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
      if (rpc && server === "refused")
        return json({ message: "Session expired", code: "P0001" }, 400);
      if (rpc === "employee_session") {
        const { action } = request.postDataJSON();
        calls.push(action);
        return json(
          action === "status"
            ? { mfa: false }
            : { expires: new Date(Date.now() + 12 * 3600_000).toISOString() },
        );
      }
      if (rpc) {
        calls.push(request.postDataJSON().op);
        const result = await demo(request.postData());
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
    const shade = page.locator("dialog.shade[open]");
    const notice = page.locator(".connectionNotice");
    const amount = shade.locator("input[name=amount]").first();
    const signIn = async () => {
      await page.getByLabel("Employee email").fill(user.email);
      await page.getByLabel("Password").fill("A fictional QA passphrase");
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await page.locator(".bay").first().waitFor();
    };
    const openPayment = async () => {
      await page.locator(".bay").nth(stay.space - 1).click();
      await shade
        .getByRole("button", { name: "Record payment", exact: true })
        .first()
        .click();
      await amount.fill("12.34");
    };
    await page.goto(hostedUrl, { timeout: 90000 });
    await signIn();
    assert.equal(await notice.count(), 0, "No notice while connected");

    for (const problem of ["down", "fault"]) {
      // A refresh fails while a payment is half entered.
      await openPayment();
      server = problem;
      await page.clock.fastForward("00:31");
      const alert = shade.locator(".connectionNotice");
      await alert.waitFor();
      assert.match(await alert.innerText(), /Connection lost/);
      assert.match(await alert.innerText(), /\d{1,2}:\d\d [AP]M/);
      assert.equal(await amount.inputValue(), "12.34", problem);
      assert.equal(await page.locator(".bay").count(), 130);

      // Working on while disconnected does not sign the employee out.
      await page.clock.fastForward("00:20");
      await amount.click();
      await amount.press("End");
      await amount.press("5");
      await page.evaluate(() => window.dispatchEvent(new Event("focus")));
      await page.clock.fastForward("00:02");
      await page.waitForTimeout(500);
      assert.equal(await page.getByLabel("Employee email").count(), 0);
      assert.equal(await amount.inputValue(), "12.345");

      // The notice stays in view and its button is a full touch target.
      const retry = alert.getByRole("button", { name: "Try again" });
      assert.ok((await retry.boundingBox()).height >= 44, "Touch target");
      const box = await alert.boundingBox();
      assert.ok(box.x >= 0 && box.x + box.width <= width, "Notice fits");
      assert.ok(box.y >= 0 && box.y < height, "Notice is visible");
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        "No sideways scrolling",
      );

      // Trying again by keyboard clears it and keeps the entry.
      server = "up";
      await retry.focus();
      await page.keyboard.press("Enter");
      await alert.waitFor({ state: "detached" });
      assert.equal(await amount.inputValue(), "12.345");
      await page.keyboard.press("Escape");
      await shade.waitFor({ state: "detached" });
    }

    // Coming back online refreshes at once, without waiting for the timer.
    server = "down";
    await page.getByRole("button", { name: "Refresh", exact: true }).click();
    await notice.waitFor();
    server = "up";
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await notice.waitFor({ state: "detached" });

    // A save that gets no reply says it may still have been recorded.
    await openPayment();
    server = "down";
    await shade.locator("form button.primary").last().click();
    await shade
      .getByText("check that it was recorded before trying again")
      .waitFor();
    server = "up";
    await page.clock.fastForward("00:31");
    await shade.locator(".connectionNotice").waitFor({ state: "detached" });

    // A refusal is not a connection problem: the lot closes as before.
    server = "refused";
    await page.clock.fastForward("00:31");
    await page.locator(".bay").first().waitFor({ state: "detached" });
    assert.equal(await notice.count(), 0);
    server = "up";
    await context.close();
    assert.deepEqual(errors, []);
  }
  console.log(
    "Kept screen, entries and sign-in through lost connections at both widths passed",
  );
} finally {
  await browser.close();
}
