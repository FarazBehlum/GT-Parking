// Read-only rehearsal against the local hosted UI and a disposable staff login.
// The expected rows come from the independent booking ledger, never the UI.
import { chromium } from "playwright";
import assert from "node:assert/strict";

const {
  QA_BOOKING_URL: project,
  QA_STAFF_EMAIL: email,
  QA_STAFF_PASSWORD: password,
  QA_BOOKING_FIXTURES: fixtures,
} = process.env;
assert(
  /^https:\/\/[a-z0-9]+\.supabase\.co$/.test(project) &&
    email &&
    password &&
    fixtures,
);
const expected = JSON.parse(Buffer.from(fixtures, "base64").toString("utf8"));
const businessDay = expected[0].day;
assert(
  expected.length > 0 &&
    expected.every(
      (x) =>
        x.day === businessDay && Number.isSafeInteger(x.cents) && x.cents > 0,
    ),
);
assert.equal(new Set(expected.map((x) => x.stay)).size, expected.length);
assert.equal(new Set(expected.map((x) => x.receipt)).size, expected.length);
const cents = expected.reduce((sum, x) => sum + x.cents, 0);
const money = (n) =>
  (n / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
const date = (d) =>
  new Date(d + "T12:00:00Z").toLocaleDateString("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
const confirmation = (x) => "CNF-" + String(x.stay).padStart(6, "0");
const url = "http://127.0.0.1:3199";
const browser = await chromium.launch({
  channel: process.env.BROWSER || "msedge",
  headless: true,
});
let stage = "open";
try {
  const page = await browser.newPage({
    viewport: { width: 1366, height: 850 },
    timezoneId: "America/New_York",
  });
  page.setDefaultTimeout(12000);
  const button = (name) =>
    page.getByRole("button", { name, exact: true }).first();
  let blocked = false;
  // Never send credentials to a different Supabase project or post a close.
  await page.route("**/*", (route) => {
    const req = route.request(),
      target = new URL(req.url());
    if (target.origin === url && ["GET", "HEAD"].includes(req.method()))
      return route.continue();
    if (target.origin === project) {
      if (req.method() === "OPTIONS" || target.pathname.startsWith("/auth/v1/"))
        return route.continue();
      if (target.pathname === "/rest/v1/rpc/employee_session")
        return route.continue();
      if (
        target.pathname === "/rest/v1/rpc/parking" &&
        req.postDataJSON().op === "read"
      )
        return route.continue();
    }
    blocked = true;
    return route.abort();
  });
  await page.goto(url, { timeout: 90000 });
  stage = "staff login";
  await page.getByLabel("Employee email").fill(email);
  await page.getByLabel("Password").fill(password);
  const read = page.waitForResponse(
    (r) =>
      r.url() === project + "/rest/v1/rpc/parking" &&
      r.request().method() === "POST",
    { timeout: 25000 },
  );
  await button("Sign in").click();
  const snapshot = await (await read).json();
  assert(
    snapshot.employees?.find((e) => e.id === snapshot.me)?.role === "staff",
  );
  await button("Parking map").waitFor();
  const verifyReceipts = async (root) => {
    const rows = root.locator(".receiptRow");
    assert.equal(await rows.count(), expected.length);
    for (const x of expected) {
      const row = rows.filter({ hasText: confirmation(x) });
      assert.equal(await row.count(), 1);
      const text = await row.innerText();
      assert.equal(
        Number(text.match(/Square · Parking advance #(\d+)/)?.[1]),
        x.receipt,
      );
      assert(text.includes("Online reservations"));
      assert((await row.locator("b").innerText()) === money(x.cents));
    }
  };
  for (const width of [1366, 390]) {
    await page.setViewportSize({ width, height: 850 });
    stage = "front desk " + width;
    await button("Front desk").click();
    await page
      .getByRole("button", { name: /^Arrivals/ })
      .first()
      .click();
    const picker = page.getByLabel("Show arrivals and departures for");
    for (const [i, x] of expected.entries()) {
      stage = "arrival " + (i + 1) + " at " + width;
      await picker.fill(x.arrival);
      const row = page.locator(".deskRow").filter({ hasText: confirmation(x) });
      await row.waitFor();
      assert((await row.locator("strong").innerText()) === "#" + x.space);
      assert((await row.innerText()).includes("Paid"));
      await row.click();
      stage = "folio " + (i + 1) + " at " + width;
      const dialog = page.getByRole("dialog");
      await dialog.getByText("Reservation folio", { exact: true }).waitFor();
      const details = await dialog.innerText();
      for (const part of [
        confirmation(x),
        "Space " + x.space + " · reserved",
        "Arrival " + date(x.arrival),
        "Expected out " + date(x.departure),
        "Agreed " + money(x.cents),
        "Received " + money(x.cents),
        "Balance $0.00",
      ]) {
        assert(details.includes(part));
      }
      assert(!details.includes("Card processing fee"));
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "hidden" });
    }
    console.log(
      width +
        "px: " +
        expected.length +
        " paid arrivals, spaces, dates and folios checked",
    );
    stage = "receipt list " + width;
    if (!(await button("Payments").isVisible())) await button("More").click();
    await button("Payments").click();
    await button("Receipts").click();
    await page.getByLabel("From", { exact: true }).fill(businessDay);
    await page.getByLabel("Through", { exact: true }).fill(businessDay);
    await page
      .getByText("Net receipts " + money(cents), { exact: true })
      .waitFor();
    await verifyReceipts(page);
    stage = "daily close " + width;
    await button("Daily close").click();
    await page.getByLabel(/Business day/).fill(businessDay);
    await page
      .getByText("Employee receipts · " + money(cents), { exact: true })
      .waitFor();
    const employee = page
      .locator("details")
      .filter({ hasText: "Online reservations" });
    await employee.locator("summary").click();
    await verifyReceipts(employee);
    for (const method of ["Cash", "Zelle", "Wire transfer", "Square"]) {
      const actual = method === "Square" ? cents : 0;
      const line = page
        .locator(".countLine")
        .filter({ hasText: "Actual " + method });
      assert(
        (await line.locator("small").innerText()) ===
          "Expected " + money(actual),
      );
      const count = line.getByRole("spinbutton");
      if (method === "Square") {
        await count.fill(String((actual - 1) / 100));
        assert((await line.locator("output b").innerText()) === "-$0.01");
        assert.notEqual(
          await page.locator('input[name="reason"]').getAttribute("required"),
          null,
        );
      }
      await count.fill(String(actual / 100));
      assert((await line.locator("output b").innerText()) === "$0.00");
    }
    assert.equal(
      await page.locator('input[name="reason"]').getAttribute("required"),
      null,
    );
    assert(await button("Close day").isEnabled());
    console.log(
      width +
        "px: " +
        businessDay +
        " Square " +
        money(cents) +
        ", other tenders $0.00, no variance, close not submitted",
    );
  }
  stage = "sign out";
  const logout = page.waitForResponse(
    (r) =>
      r.url().startsWith(project + "/auth/v1/logout") &&
      r.request().method() === "POST",
  );
  await button("Sign out").click();
  await button("Sign in").waitFor();
  assert((await logout).ok());
  assert(!blocked);
} catch (error) {
  console.error("Failed at " + stage + " (" + error.name + ")");
  process.exitCode = 1;
} finally {
  await browser.close();
}
