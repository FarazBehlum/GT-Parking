import { fictionalUrl } from "./fictional.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { formatInTimeZone } from "date-fns-tz";

// Front desk Staying list: everyone checked in now, by space, with due-out and
// overdue stays marked, search, keyboard use and the phone and desktop layouts.
const url = fictionalUrl;
const zone = "America/New_York";
const today = formatInTimeZone(new Date(), zone, "yyyy-MM-dd");
const shift = (date, by) => {
  const next = new Date(date + "T12:00:00Z");
  next.setUTCDate(next.getUTCDate() + by);
  return next.toISOString().slice(0, 10);
};
const short = (date) =>
  new Date(date + "T12:00:00Z").toLocaleDateString("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
    year: date.startsWith(today.slice(0, 4)) ? undefined : "numeric",
  });
const browser = await chromium.launch({
  channel: process.env.BROWSER || "msedge",
  headless: true,
});
try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
  });
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const api = async (op, p = {}) => {
    const response = await page.request.post(url + "/api/demo", {
      data: { op, p },
    });
    const result = await response.json();
    assert.ok(result.data, result.error);
    return result.data;
  };
  const tab = (name) =>
    page.getByRole("button", { name: new RegExp("^" + name) }).first();
  const badge = async (name) =>
    Number(await tab(name).locator("b").innerText());
  const rows = page.locator(".deskRow");
  const summary = page.locator(".desk [role=status]");
  const search = page.getByLabel(
    "Search by confirmation, space, name, phone or plate",
  );
  const fits = async () =>
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
      "No sideways scrolling",
    );
  await page.goto(url, { timeout: 90000 });
  await page.getByText("Fictional demo").waitFor({ timeout: 60000 });

  // A walk-in checked in now, leaving in three days.
  const data = await api("read");
  const free = data.spaces.filter(
    (s) => !s.blocked && !data.rentals.some((r) => r.space === s.id),
  );
  const name = "Staying check " + Date.now();
  const leaves = shift(today, 3);
  await api("walk", {
    space: free[0].id,
    name,
    terms: "advance",
    ratePlan: "standard",
    price: 90,
    departureDate: leaves,
  });
  const active = (await api("read")).rentals.filter(
    (r) => r.state === "active",
  );
  assert.ok(active.length >= 2, "The demo has checked-in stays");

  await page.getByRole("button", { name: "Front desk", exact: true }).click();
  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  await tab("Arrivals").click();
  const departing = await badge("Departures");
  const overdue = await badge("Overdue");

  // Reach Staying with the keyboard: it follows Departures.
  await tab("Departures").focus();
  await page.keyboard.press("Tab");
  assert.match(
    await page.evaluate(() => document.activeElement.textContent),
    /^Staying/,
  );
  await page.keyboard.press("Enter");
  assert.equal(await tab("Staying").getAttribute("aria-pressed"), "true");
  assert.equal(await badge("Staying"), active.length);
  await rows.first().waitFor();
  assert.equal(await rows.count(), active.length);
  assert.equal(
    await page.getByLabel("Show arrivals and departures for").count(),
    0,
    "Staying is always now, so it has no day picker",
  );

  // Rows go by space. Each shows when it came in and is due out.
  const spaces = (await rows.locator("strong").allInnerTexts()).map((s) =>
    s.startsWith("#") ? Number(s.slice(1)) : Infinity,
  );
  assert.deepEqual(
    spaces,
    [...spaces].sort((a, b) => a - b),
  );
  const statuses = await rows
    .locator("span:nth-of-type(2)")
    .evaluateAll((spans) =>
      spans.map((s) => ({
        label: s.firstChild.textContent,
        when: s.querySelector("small").textContent,
        late: s.classList.contains("deskLate"),
      })),
    );
  const window =
    /^In [A-Z][a-z]{2} \d{1,2}(, \d{4})? · (Out [A-Z][a-z]{2} \d{1,2}(, \d{4})?|No departure date)$/;
  for (const s of statuses) {
    assert.ok(
      ["Staying", "Due out today", "Overdue"].includes(s.label),
      s.label,
    );
    assert.match(s.when, window);
    assert.equal(s.late, s.label === "Overdue");
  }
  // Due-out and overdue counts agree with today's other lists.
  const counted = (label) => statuses.filter((s) => s.label === label).length;
  assert.equal(counted("Due out today"), departing);
  assert.equal(counted("Overdue"), overdue);
  const expected = [
    active.length + " checked in now",
    departing && departing + " due out today",
    overdue && overdue + " overdue",
  ]
    .filter(Boolean)
    .join(" · ");
  assert.equal(await summary.innerText(), expected);

  // The new walk-in.
  const mine = rows.filter({ hasText: name });
  assert.deepEqual(
    await mine
      .locator("span:nth-of-type(2)")
      .evaluate((s) => [
        s.firstChild.textContent,
        s.querySelector("small").textContent,
      ]),
    ["Staying", "In " + short(today) + " · Out " + short(leaves)],
  );

  // Phone: four lists share the first row, tools the second, all easy to tap.
  const boxes = {};
  for (const n of [
    "Arrivals",
    "Departures",
    "Staying",
    "Overdue",
    "Waiting list",
    "Shift notes",
    "Activity",
  ]) {
    boxes[n] = await tab(n).boundingBox();
    assert.ok(boxes[n].height >= 44, n + " is easy to tap");
  }
  for (const n of ["Departures", "Staying", "Overdue"])
    assert.equal(Math.round(boxes[n].y), Math.round(boxes.Arrivals.y), n);
  assert.ok(boxes["Waiting list"].y > boxes.Arrivals.y);
  await fits();
  await page
    .locator(".desk")
    .screenshot({ path: ".qa/desk-staying-phone.png" });

  // Search narrows the list and its count.
  await search.fill(name);
  await rows.first().waitFor();
  assert.equal(await rows.count(), 1);
  assert.equal(await badge("Staying"), 1);
  assert.equal(await summary.innerText(), "1 checked in now");
  await search.fill("no such driver anywhere");
  await page.getByText("No matching stays.", { exact: true }).waitFor();
  await search.fill("");

  // A row opens the stay.
  await mine.click();
  const dialog = page.getByRole("dialog");
  await dialog.getByText(name, { exact: false }).first().waitFor();
  await dialog.getByRole("button", { name: "Close", exact: true }).click();

  // A day picked for arrivals stays picked; Staying still shows now.
  await tab("Arrivals").click();
  await page.getByRole("button", { name: "Next day", exact: true }).click();
  await tab("Staying").click();
  assert.equal(await rows.count(), active.length);
  await tab("Arrivals").click();
  assert.equal(
    await page.getByLabel("Show arrivals and departures for").inputValue(),
    shift(today, 1),
  );

  // Desktop: all seven lists and tools in one row.
  await page.setViewportSize({ width: 1440, height: 900 });
  await tab("Staying").click();
  const top = Math.round((await tab("Arrivals").boundingBox()).y);
  for (const n of ["Staying", "Overdue", "Activity"])
    assert.equal(Math.round((await tab(n).boundingBox()).y), top, n);
  await fits();
  await page.locator(".desk").screenshot({
    path: ".qa/desk-staying-desktop.png",
  });
  assert.deepEqual(errors, []);
  console.log("Front desk staying list passed");
} finally {
  await browser.close();
}
