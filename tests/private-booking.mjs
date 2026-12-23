// Staging only. Never creates holds, enters driver details or contacts Square.
import assert from "node:assert/strict";
import { chromium } from "playwright";

const origin = "https://app.gttruckparking.com";
const api = origin + "/book/api";
// This file is installed by the operator, outside the public source tree.
const association = await fetch(
  origin + "/.well-known/apple-developer-merchantid-domain-association",
  { redirect: "error", cache: "no-store" },
);
assert.equal(association.status, 200);
const associationBody = await association.text();
assert(
  associationBody.trim().length > 100 &&
    !/<(?:!doctype|html)\b/i.test(associationBody),
  "Expected the Apple Pay domain file",
);
console.log("Apple Pay domain file served without redirects");
const noStore = (response) =>
  assert.match(response.headers.get("cache-control") || "", /\bno-store\b/);
for (const suffix of ["", "?return=1"]) {
  const response = await fetch(origin + "/book" + suffix, {
    redirect: "manual",
  });
  assert.equal(response.status, 307);
  noStore(response);
  assert.equal(
    response.headers.get("location"),
    "https://gttruckparking.com/#reserve",
  );
}
for (const op of ["availability", "status", "checkout", "cancel"]) {
  const response = await fetch(api, {
    method: "POST",
    redirect: "error",
    headers: { origin, "Content-Type": "application/json" },
    body: JSON.stringify({ op }),
  });
  assert.equal(response.status, 403, op);
  noStore(response);
}
// The invitation-only wallet test belongs to a separate verification mode.
assert.equal(
  (await fetch(origin + "/book/test", { redirect: "manual" })).status,
  404,
);
assert.equal((await fetch(api + "?webhook")).status, 200);
for (const query of ["?cleanup", "?webhook"]) {
  assert.equal(
    (await fetch(api + query, { method: "POST", body: "{}" })).status,
    403,
  );
}
console.log(
  "Public checkout redirected, guest API blocked, webhook reachable and unsigned jobs denied",
);

const {
  QA_STAFF_EMAIL: email,
  QA_STAFF_PASSWORD: password,
  NEXT_PUBLIC_SUPABASE_URL: project,
} = process.env;
const browser = await chromium.launch({
  channel: process.env.BROWSER || "msedge",
});
let stage = "logged-out page";
try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    timezoneId: "America/New_York",
  });
  page.setDefaultTimeout(20000);
  const button = (name) => page.getByRole("button", { name });
  const form = page.locator(".gtBook");
  const url = origin + "/book/sandbox";
  for (const suffix of ["?return=1", ""]) {
    const response = await page.goto(url + suffix);
    assert.equal(response.status(), 200);
    assert.match(
      (await response.headerValue("cache-control")) || "",
      /\bno-store\b/,
    );
    await button("Sign in").waitFor();
    assert.equal(await form.count(), 0);
  }
  console.log("Private page requires employee sign-in");
  if (email || password) {
    assert(
      email && password && /^https:\/\/[a-z0-9]+\.supabase\.co$/.test(project),
    );
    stage = "employee login";
    await page.route("**/*", (route) => {
      const req = route.request(),
        target = new URL(req.url());
      if (
        target.origin === project &&
        (target.pathname.startsWith("/auth/v1/") ||
          target.pathname === "/rest/v1/rpc/employee_session")
      )
        return route.continue();
      if (
        target.origin === origin &&
        (req.method() === "GET" ||
          (req.url() === api && req.postDataJSON().op === "availability"))
      )
        return route.continue();
      return route.abort();
    });
    await page.getByLabel("Employee email").fill(email);
    await page.getByLabel("Password").fill(password);
    await button("Sign in").click();
    await form.waitFor();
    assert((await page.locator(".bookDemo").innerText()).includes("Sandbox"));
    let lastRequest;
    for (const width of [390, 1366]) {
      stage = "authenticated availability at " + width;
      await page.setViewportSize({ width, height: 844 });
      if (width === 1366) await page.reload();
      await form.waitFor();
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      );
      const result = page.waitForResponse(
        (r) => r.url() === api && r.request().method() === "POST",
      );
      await button(/Check availability/).click();
      const response = await result;
      assert.equal(response.status(), 200);
      lastRequest = response.request();
      await form.locator('input[name="name"]').waitFor();
      console.log(width + "px employee availability passed");
    }
    stage = "logout";
    const logout = page.waitForResponse(
      (r) =>
        r.url().startsWith(project + "/auth/v1/logout") &&
        r.request().method() === "POST",
    );
    await button("Sign out").click();
    assert((await logout).ok());
    stage = "revoked session";
    const authorization = await lastRequest.headerValue("authorization");
    assert(authorization?.startsWith("Bearer "));
    const stale = await fetch(api, {
      method: "POST",
      redirect: "error",
      headers: { origin, authorization, "Content-Type": "application/json" },
      body: lastRequest.postData(),
    });
    assert.equal(stale.status, 403);
    console.log("After logout the previous session cannot check availability");
    stage = "return after logout";
    await page.goto(url + "?return=1");
    await button("Sign in").waitFor();
    assert.equal(await form.count(), 0);
    console.log("Signed out and return URL requires login");
  }
} catch (e) {
  console.error(
    "Private booking check failed at " + stage + " (" + e.name + ")",
  );
  process.exitCode = 1;
} finally {
  await browser.close();
}
