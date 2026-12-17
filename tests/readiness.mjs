import { fictionalUrl } from "./fictional.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
const browser = await chromium.launch({
  channel: process.env.BROWSER || "msedge",
});
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 960 },
  });
  page.setDefaultTimeout(15000);
  const errors = [],
    leaks = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (req) => {
    if ((req.url() + (req.postData() || "")).includes("QA_ONLY_177"))
      leaks.push(req.method());
  });
  const btn = (name) => page.getByRole("button", { name, exact: true }).first();
  const click = (name) => btn(name).click();
  const dash = page.locator(".readiness");
  const open = async () => {
    await click("Readiness");
    await dash.waitFor();
  };
  const upload = async (...files) =>
    page.getByLabel("Readiness files").setInputFiles(
      files.map((obj, i) => ({
        name: "file" + i + ".json",
        mimeType: "application/json",
        buffer: Buffer.from(JSON.stringify(obj)),
      })),
    );
  await page.goto(fictionalUrl, { timeout: 90000 });
  await click("Migration Center");
  await open();
  await dash.getByText("Waiting for review files").waitFor();
  await click("Try fictional data");
  const total = dash.locator(".rdMoney>strong");
  assert.equal(await total.innerText(), "$30.00");
  await dash.getByText("$60.00", { exact: true }).first().waitFor();
  if (process.env.QA_SCREEN)
    await page.screenshot({ path: process.env.QA_SCREEN });
  const queue = dash.locator(".rdQueue button");
  const split = dash.locator(".rdSplit button");
  assert.match(await split.last().innerText(), /\$30\.00/);
  await split.last().click();
  await queue.filter({ hasText: "0007" }).first().press("Enter");
  const detail = dash.getByRole("dialog");
  await detail.getByText(/Payment with this stay ID/).waitFor();
  await detail.getByRole("button", { name: /Payment 8/ }).click();
  await page.getByRole("heading", { name: "Payment 8", exact: true }).waitFor();
  await page.locator(".mcLinks .mcDetail select").selectOption("Payment 7");
  await page.getByRole("checkbox").check();
  await page.locator(".mcLinks textarea").fill("QA_ONLY_177");
  await click("Exclude duplicate");
  await open();
  assert.match(await split.first().innerText(), /\$30\.00/);
  await split.first().click();
  assert.equal(await queue.count(), 1);
  await queue.first().click();
  await detail.getByText(/Reviewed folio agrees/).waitFor();
  await page.keyboard.press("Escape");
  await dash.locator(".rdStats button").filter({ hasText: "Excluded" }).click();
  assert.equal(await queue.count(), 1);
  assert.match(await queue.first().innerText(), /Payment 8/);
  assert.equal(await total.innerText(), "$30.00");
  await dash
    .locator(".rdStats button")
    .filter({ hasText: "Discrepancies" })
    .click();
  await queue.filter({ hasText: "Space 5" }).first().click();
  await page.getByRole("heading", { name: "Space 5", exact: true }).waitFor();
  await page
    .getByRole("combobox", { name: "Observed", exact: true })
    .selectOption("Present");
  await page.locator(".mcDetail textarea").fill("ID checked with driver");
  await click("Approve check");
  await open();
  assert.equal(
    await queue.filter({ hasText: "Verify the stay ID" }).count(),
    0,
  );
  await page.setViewportSize({ width: 390, height: 844 });
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  page.once("dialog", (d) => d.accept());
  await click("Clear reviews");
  const folios = {
    imported: false,
    reviewed_due: "45.00",
    folios: {
      QA_ONLY_177: {
        register_row: 7,
        space: "4",
        agreed: "100.00",
        paid: "50.00",
        discount: {
          amount: "5",
          reason: "Test",
          recorded_by: "QA",
          recorded_at: "2026-12-01",
        },
        balance: "45.00",
        status: "open",
      },
      "0002": {
        register_row: 8,
        space: "15",
        agreed: "20.00",
        paid: "30.00",
        discount: null,
        balance: "-10.00",
        status: "credit",
      },
    },
  };
  await upload(folios);
  await dash
    .locator(".rdMoney>strong")
    .getByText("$45.00")
    .or(dash.locator(".rdMoney>strong").filter({ hasText: "$45.00" }))
    .first()
    .waitFor();
  await dash.locator(".rdMoney").getByText("$10.00").waitFor();
  await dash.getByRole("button", { name: "QA_ONLY_177", exact: true }).click();
  await detail.getByText(/Discount .*Test/).waitFor();
  assert.ok(await detail.evaluate((el) => el.scrollWidth <= el.clientWidth));
  await detail.getByRole("button", { name: "Close" }).click();
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await upload({ ...folios, reviewed_due: "35.00" });
  await dash.getByRole("alert").waitFor();
  assert.equal(await total.innerText(), "$45.00");
  await click("Clear reviews");
  const loadReview = async (tab) => {
    await click(tab);
    await click("Try fictional data");
    const download = page.waitForEvent("download");
    await click("Save review file");
    const raw = JSON.parse(
      await (
        await import("node:fs/promises")
      ).readFile(await (await download).path(), "utf8"),
    );
    await click("Close review");
    raw.fictional = false;
    return raw;
  };
  const lot = await loadReview("Physical occupancy"),
    links = await loadReview("Payment matching");
  const bill = links.records.find((x) => x.kind === "Stay");
  Object.assign(bill, {
    ref: "QA_ONLY_177",
    space: "4",
    amount: "100",
    paid: "50",
  });
  lot.bays.forEach((b) => (b.occupied = false));
  await open();
  await upload(links, lot, folios);

  await dash.getByText("Physical occupancy", { exact: true }).first().waitFor();
  await dash
    .getByText(/Matched receipts differ/)
    .first()
    .waitFor();
  assert.equal(await total.innerText(), "$45.00");
  await dash
    .locator(".rdQueue button")
    .filter({ hasText: "Missing stay ID" })
    .last()
    .waitFor();
  await dash
    .getByText(/Stay identity needs approval/)
    .first()
    .waitFor();
  assert.match(await split.last().innerText(), /\$45\.00[\s\S]*\$10\.00/);
  assert.deepEqual(errors, []);
  assert.deepEqual(leaks, []);
  console.log(
    "Readiness navigation, decisions, local file validation, discounts, credits and mobile view passed",
  );
} finally {
  await browser.close();
}
