import { fictionalUrl } from "./fictional.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { formatInTimeZone } from "date-fns-tz";

// Only run against the disposable fictional lot. undo-checkin.mjs checks roles.
const post = async (op, p = {}) => {
  const response = await fetch(fictionalUrl + "/api/demo", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ op, p }),
  });
  const { data, error } = await response.json();
  if (error) throw Error(error);
  return data;
};
const date = (days) =>
  formatInTimeZone(
    new Date(Date.now() + days * 86400000),
    "America/New_York",
    "yyyy-MM-dd",
  );
const lot = await post("read");
const taken = new Set(
  lot.rentals
    .filter((r) => ["active", "reserved"].includes(r.state))
    .map((r) => r.space),
);
const free = lot.spaces
  .filter((s) => !s.blocked && !taken.has(s.id))
  .map((s) => s.id);
const terms = {
  departureDate: date(1),
  terms: "advance",
  ratePlan: "standard",
  price: 30,
};
const booked = await post("reserve", {
  ...terms,
  name: "Undo reservation",
  plate: "UNDO-1",
  space: free[0],
  arrivalDate: date(0),
});
const walk = await post("walk", {
  ...terms,
  name: "Undo walk-in",
  plate: "UNDO-2",
  space: free[1],
});
await post("payment", { rental: walk.rental, amount: 30, method: "Cash" });
const stay = async (id) =>
  (await post("read")).rentals.find((r) => r.id === id);

const browser = await chromium.launch({
  channel: process.env.BROWSER || "msedge",
});
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(25000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(fictionalUrl, { timeout: 90000 });
  const dialog = page.getByRole("dialog");
  const button = (name) => dialog.getByRole("button", { name, exact: true });
  const openSpace = async (n) => {
    await page
      .getByRole("button", { name: new RegExp("^Space " + n + " ") })
      .first()
      .press("Enter", { timeout: 60000 });
    const full = dialog.getByRole("button", { name: /Open stay|CNF-/ });
    if (!(await button("Change log").count()) && (await full.count()))
      await full.first().click();
    await button("Change log").waitFor();
  };
  const shot = async (name) => {
    if (process.env.SHOT)
      await page.screenshot({ path: process.env.SHOT + "-" + name + ".png" });
  };
  // Reservation: check in by accident, then undo with the keyboard.
  await openSpace(free[0]);
  assert.equal(await button("Undo check-in").count(), 0);
  await button("Check in").click();
  await dialog.locator("form button.primary").click();
  await button("Undo check-in").waitFor();
  await shot("stay");
  await button("Undo check-in").press("Enter");
  await dialog.getByText(/goes back to Reserved/).waitFor();
  const submit = dialog.locator("form button.primary");
  const confirm = dialog.getByRole("checkbox", { name: /was a mistake/ });
  await submit.click();
  assert.equal((await stay(booked.rental)).state, "active");
  await dialog.getByLabel("Reason *").fill("Wrong truck");
  await submit.click();
  assert.equal((await stay(booked.rental)).state, "active");
  await confirm.press("Space");
  assert.ok(await dialog.evaluate((e) => e.scrollWidth <= e.clientWidth + 1));
  assert.ok((await submit.boundingBox()).height >= 44);
  assert.ok((await dialog.locator(".confirmUndo").boundingBox()).height >= 44);
  await shot("undo-phone");
  await page.setViewportSize({ width: 1280, height: 850 });
  await shot("undo-desktop");
  await page.setViewportSize({ width: 390, height: 844 });
  await submit.press("Enter");
  await button("Check in").waitFor();
  assert.equal((await stay(booked.rental)).state, "reserved");
  await button("Change log").click();
  await dialog.getByRole("heading", { name: "Check-in undone" }).waitFor();
  await dialog.getByText(/Wrong truck/).waitFor();
  await button("Close").click();
  // A paid walk-in explains what to do first.
  await openSpace(free[1]);
  await button("Undo check-in").click();
  await dialog.getByText(/refund or correct it first/).waitFor();
  assert.equal(await dialog.locator("form").count(), 0);
  await shot("blocked");
  await button("Back to stay").click();
  const receipt = (await post("read")).payments.find(
    (p) => p.rental === walk.rental,
  );
  await post("correction", {
    original: receipt.id,
    amount: 30,
    reason: "Entered by mistake",
  });
  await page.reload();
  await button("Undo check-in").click();
  await dialog.getByText(/will be cancelled/).waitFor();
  await dialog.getByLabel("Reason *").fill("Duplicate entry");
  await confirm.press("Space");
  await dialog.locator("form button.primary").click();
  await dialog.getByText("· cancelled").waitFor();
  assert.equal((await stay(walk.rental)).state, "cancelled");
  await button("Close").click();
  await page
    .getByRole("button", { name: `Space ${free[1]} Available`, exact: true })
    .first()
    .waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "Undo check-in phone layout, keyboard, confirmation, history, paid walk-in and reopened space passed",
  );
} finally {
  await browser.close();
}
