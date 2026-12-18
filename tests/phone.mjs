import { fictionalUrl } from "./fictional.mjs";
import { chromium } from "playwright";
import { formatInTimeZone } from "date-fns-tz";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: process.env.BROWSER || "msedge",
  headless: true,
});
try {
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  p.on("pageerror", (e) => console.log(e.message.slice(0, 180)));
  // Keep the collision fixture inside the search window on long-running demos.
  await p.route("**/api/demo", async (route) => {
    if (route.request().postDataJSON().op !== "read") return route.continue();
    const response = await route.fetch();
    const json = await response.json();
    const booking = json.data.rentals.find(
      (r) => r.space === 7 && r.state === "reserved",
    );
    if (booking && Date.parse(booking.departure) < Date.now() + 3600000) {
      booking.arrival = new Date(Date.now() + 3600000).toISOString();
      booking.departure = new Date(Date.now() + 9 * 3600000).toISOString();
    }
    await route.fulfill({ response, json });
  });
  await p.goto(fictionalUrl, { timeout: 90000 });
  const click = (name) =>
    p
      .getByRole("button", { name, exact: true })
      .first()
      .click({ timeout: 5000 });
  try {
    await p.locator(".bay").first().waitFor({ timeout: 25000 });
    assert(await p.getByText("Fictional demo").isVisible());
    assert.equal(await p.locator(".bay").count(), 130);
    assert(await p.getByText("Office", { exact: true }).isVisible());
    assert(await p.getByText("Workshop", { exact: true }).isVisible());
    assert(
      await p.getByText("Reserved parking area", { exact: true }).isVisible(),
    );
    assert.equal(await p.locator(".filters button").count(), 7);
    assert(await p.evaluate(() => document.body.scrollWidth <= 390));
    await click("Space 7 Reserved");
    const dialog = p.getByRole("dialog");
    assert.equal(
      await dialog
        .getByRole("button", { name: /Walk-in check-in|Reserve space/ })
        .count(),
      0,
    );
    assert(await dialog.getByText(/Arrival .*Expected out/).isVisible());
    await click("Close");
    assert.equal(await p.locator(".availability").count(), 0);
    await click("Availability");
    const dateAt = (hours) =>
      formatInTimeZone(
        new Date(Date.now() + hours * 3600000),
        "America/New_York",
        "yyyy-MM-dd",
      );
    await click("Today");
    await p.locator(".dateResults").waitFor();
    const until = p.locator(".availability [name=departure]");
    const today = await until.inputValue();
    assert.equal(today, dateAt(0));
    await click("Check in space 2");
    assert.equal(await dialog.locator("[name=arrival]").count(), 0);
    assert.equal(await dialog.locator("[name=departure]").inputValue(), today);
    await click("Close");
    await until.fill(dateAt(5));
    await click("Find spaces");
    await p.locator(".dateResults").waitFor();
    for (const id of [1, 7, 10]) {
      assert.equal(
        await p.locator(`[aria-label="Check in space ${id}"]`).count(),
        0,
      );
    }
    await click("Scheduled arrival");
    const search = async (a, b) => {
      await p.locator(".availability [name=arrival]").fill(a);
      await p.locator(".availability [name=departure]").fill(b);
      await click("Find spaces");
    };
    await search(dateAt(-48), dateAt(5));
    await p.getByText("Choose today or a future arrival date.").waitFor();
    assert.equal(
      await p
        .locator(
          ".availability input[type=time], .availability input[type=datetime-local]",
        )
        .count(),
      0,
    );
    await search(dateAt(72), dateAt(48));
    await p.getByText("Departure cannot be before arrival.").waitFor();
    await search(today, dateAt(24));
    await p.locator(".dateResults").waitFor();
    assert.equal(await p.locator('[aria-label="Reserve space 7"]').count(), 0);
    await click("Reserve space 2");
    assert.equal(await dialog.locator("[name=price]").inputValue(), "30");
    assert.equal(
      await dialog.locator('input[type="datetime-local"]').count(),
      0,
    );
    await click("Close");
    const arrival = dateAt(96),
      departure = arrival;
    await search(arrival, departure);
    await click("Reserve space 7");
    const ratePlan = dialog.getByLabel("Rate plan");
    assert.equal(await dialog.locator("[name=price]").inputValue(), "30");
    await dialog.locator("[name=departure]").fill(dateAt(144));
    await ratePlan.selectOption("credit");
    assert.equal(await dialog.locator("[name=price]").inputValue(), "62");
    await dialog.locator("[name=departure]").fill(departure);
    await ratePlan.selectOption("monthly");
    await dialog.getByLabel("Agreed monthly amount").fill("450.25");
    assert.equal(await dialog.locator("[name=price]").inputValue(), "450.25");
    assert.equal(await dialog.locator(".stayPrice output").count(), 0);
    assert.equal(await dialog.locator("[name=arrival]").inputValue(), arrival);
    assert.equal(
      await dialog.locator("[name=departure]").inputValue(),
      departure,
    );
    await ratePlan.selectOption("standard");
    await dialog.locator("input[name=name]").fill("Date change demo");
    await click("Reserve space");
    const reference = await dialog.locator(".confirmationNumber").innerText();
    assert.match(reference, /^CNF-\d{6,}$/);
    await click("Edit dates");
    const saveDates = dialog.getByRole("button", { name: "Save dates" });
    assert(await saveDates.isDisabled());
    assert.equal(await dialog.locator("[name=arrival]").inputValue(), arrival);
    await dialog.locator("[name=arrival]").fill(dateAt(120));
    assert(await saveDates.isDisabled());
    await dialog.locator("[name=departure]").fill(dateAt(168));
    await dialog.getByText("2 days × $30.00").waitFor();
    assert(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth));
    await saveDates.click();
    await dialog.getByText(/Agreed \$60.00/).waitFor({ timeout: 5000 });
    assert.equal(
      await dialog.locator(".confirmationNumber").innerText(),
      reference,
    );
    await click("Close");
    await click("Front desk");
    const lookup = p.getByRole("searchbox");
    await lookup.fill(reference.toLowerCase().replace("-", " "));
    const result = p.locator('[aria-label="Confirmation lookup"] .row');
    assert.equal(await result.count(), 1);
    assert.match(await result.innerText(), /Date change demo/);
    await result.press("Enter");
    await click("Edit dates");
    assert.equal(
      await dialog.locator("[name=arrival]").inputValue(),
      dateAt(120),
    );
    assert.equal(
      await dialog.locator("[name=departure]").inputValue(),
      dateAt(168),
    );
    await click("Back to stay");
    await click("Cancel reservation");
    await dialog.locator("[name=reason]").fill("End date edit test");
    await click("Cancel reservation");
    await dialog
      .getByText(/cancelled/)
      .first()
      .waitFor({ timeout: 5000 });
    assert.equal(
      await dialog.getByRole("button", { name: "Edit dates" }).count(),
      0,
    );
    await click("Close");
    await click("Parking map");
    await lookup.fill(reference.slice(4));
    assert.match(await result.innerText(), /cancelled/);
    await lookup.fill("CNF-99999999999");
    await p.getByText("No stay found for this confirmation number.").waitFor();
    await lookup.fill("");
    await click("Expand map");
    await p.locator(".expanded").waitFor();
    await p.keyboard.press("Escape");
    await p.locator(".expanded").waitFor({ state: "detached" });
    const areas = p.getByLabel("Jump to parking area");
    for (const [index, number] of [1, 39, 63, 89, 105, 113, 117].entries()) {
      await areas.selectOption(String(index));
      await p.waitForFunction(
        (n) => {
          const box = document
            .querySelector(".viewport")
            .getBoundingClientRect();
          const bay = document
            .querySelectorAll(".bay")
            [n - 1].getBoundingClientRect();
          return (
            bay.top >= box.top &&
            bay.bottom <= box.bottom &&
            bay.left >= box.left &&
            bay.right <= box.right
          );
        },
        number,
        { timeout: 3000 },
      );
    }
    await p.locator(".filters button").first().click();
    const status = p.getByLabel("Filter by parking status");
    assert.equal(await status.inputValue(), "0");
    for (let i = 0; i < 7; i++) {
      await status.selectOption(String(i));
      const expected = Number(
        (await status.locator("option:checked").innerText()).match(
          /\((\d+)\)/,
        )[1],
      );
      assert.equal(await p.locator(".bay").count(), expected);
      assert.equal(await p.locator(".bay.s" + i).count(), expected);
    }
    await status.selectOption("5");
    await click("List");
    assert.equal(await p.locator(".spaces button:not(.s5)").count(), 0);
    await click("Map");
    await click("Clear status filter");
    assert.equal(await p.locator(".bay").count(), 130);
    await click("List");
    assert(
      await p
        .locator(".spaces button")
        .first()
        .evaluate((el) => el.offsetHeight >= 44),
    );
    assert.equal(await p.locator(".spaces button").count(), 130);
    await click("Map");
    await click("Fit");
    assert(
      await p
        .locator(".viewport")
        .evaluate((e) => e.scrollWidth <= e.clientWidth + 1),
    );
    await click("Zoom in");
    await click("Zoom in");
    await click("Find entrance 2");
    await p.waitForFunction(() => {
      const rect = (selector) =>
        document.querySelector(selector).getBoundingClientRect();
      const gate = rect(".plan svg g:last-child rect"),
        box = rect(".viewport"),
        secondGate = rect(".plan g[aria-label='Gate at Entrance 2'] rect"),
        barrier = rect(".plan g[aria-label^='Gate'] rect"),
        wall = rect(".plan g[aria-label^='Wall'] path");
      return (
        secondGate.bottom < gate.top &&
        secondGate.left >= gate.left &&
        secondGate.right <= gate.right &&
        gate.left >= box.left &&
        gate.bottom <= box.bottom &&
        gate.right < rect(".bay[aria-label^='Space 105 ']").left &&
        barrier.bottom < rect(".bay[aria-label^='Space 113 ']").top &&
        barrier.bottom < rect(".bay[aria-label^='Space 117 ']").top &&
        barrier.left <= rect(".bay[aria-label^='Space 113 ']").left &&
        barrier.right >= rect(".bay[aria-label^='Space 117 ']").left &&
        wall.left > rect(".bay[aria-label^='Space 112 ']").right &&
        wall.right < rect(".bay[aria-label^='Space 113 ']").left
      );
    });
    await click("Find entrance 1");
    await p.waitForTimeout(300);
    assert(
      await p
        .locator(".viewport")
        .evaluate((e) => e.scrollLeft > 0 && e.scrollTop > 0),
    );
    await click("Space 113 Available");
    await click("Walk-in check-in");
    await p.locator("input[name=name]").fill("Phone demo");
    await dialog.locator("input[name=phone]").fill("(954) 555-0123");
    await ratePlan.selectOption("pending");
    await dialog.locator("[name=notes]").fill("Internal only");
    await click("Walk-in check-in");
    await click("Set agreed price");
    await ratePlan.selectOption("credit");
    await click("Set agreed price");
    await click("Record payment");
    assert.equal(await dialog.locator("[name=amount]").inputValue(), "31");
    assert.equal(await dialog.locator("[name=method]").inputValue(), "Square");
    await click("Record payment");
    await p.getByText("Balance $0.00").waitFor({ timeout: 5000 });
    await click("Invoices & receipts");
    await dialog
      .getByLabel("Document", { exact: true })
      .selectOption("Receipt");
    await dialog.locator(".docPreview img").first().waitFor();
    await click("Text");
    const phone = dialog.getByLabel("Customer phone");
    const sms = dialog.locator(".textDraft a");
    assert.equal(await phone.inputValue(), "(954) 555-0123");
    const draftUri = await sms.getAttribute("href");
    assert.match(draftUri, /^sms:\+19545550123\?body=/);
    const body = decodeURIComponent(draftUri.split("body=")[1]);
    assert.match(body, /Receipt RCT-/);
    assert.match(body, /Paid \$31.00/);
    assert(body.includes("gt.businessgroupfl@gmail.com"));
    assert.doesNotMatch(body, /Internal only/);
    await phone.fill("9545550123,9545550124");
    assert.equal(await sms.getAttribute("href"), null);
    await phone.fill("+44 7700 900123");
    await dialog.locator(".textDraft textarea").fill("Test & verify");
    assert.equal(
      await sms.getAttribute("href"),
      "sms:+447700900123?body=Test%20%26%20verify",
    );
    assert(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth));
    await click("Email");
    await dialog.getByLabel("Send to").fill("demo@example.com");
    const draft = p.waitForEvent("download");
    await click("Create email draft");
    const email = await (
      await import("node:fs/promises")
    ).readFile(await (await draft).path(), "utf8");
    assert.match(email, /To: demo@example.com/);
    assert.match(email, /X-Unsent: 1/);
    const plain = email
      .split("Content-Transfer-Encoding: base64")[1]
      .split("--")[0];
    assert(
      Buffer.from(plain, "base64")
        .toString()
        .includes("gt.businessgroupfl@gmail.com"),
    );
    assert.match(email, /application\/pdf/);
    const download = p.waitForEvent("download");
    await click("Download PDF");
    const bytes = await (
      await import("node:fs/promises")
    ).readFile(await (await download).path());
    const attachment = email
      .split("Content-Transfer-Encoding: base64\r\n\r\n")
      .at(-1)
      .split("\r\n--")[0];
    assert.deepEqual(Buffer.from(attachment, "base64"), bytes);
    const { PDFDocument } = await import("pdf-lib");
    const pdf = await PDFDocument.load(bytes);
    assert.match(pdf.getTitle(), /Receipt RCT-/);
    assert.equal(pdf.getPageCount(), 1);
    await p.evaluate(() => {
      Object.defineProperty(navigator, "canShare", { value: () => true });
      Object.defineProperty(navigator, "share", {
        value: async ({ files }) => {
          window.sharedName = files[0].name;
        },
      });
    });
    await click("Share PDF");
    assert.match(
      await p.evaluate(() => window.sharedName),
      /^GT-Parking-RCT-.*\.pdf$/,
    );
    await click("‹ Back to stay");
    await click("Check out");
    await click("Check out");
    await p.getByText(/Space 113 · closed/).waitFor({ timeout: 5000 });
    await click("Close");
    await p.setViewportSize({ width: 1366, height: 900 });
    for (const name of [
      "Dashboard",
      "Customers",
      "Stays",
      "Payments",
      "Expenses",
      "Settings",
      "Parking map",
    ])
      await click(name);
    const first = p.locator(".bay").first();
    await first.focus();
    await p.keyboard.press("Enter");
    await p.getByRole("dialog").waitFor();
    await p.keyboard.press("Escape");
    await p.getByRole("dialog").waitFor({ state: "hidden" });
    await p.setViewportSize({ width: 1920, height: 945 });
    await p.waitForFunction(() => {
      const viewport = document.querySelector(".viewport");
      const plan = document.querySelector(".plan");
      return (
        plan.clientWidth > viewport.clientWidth * 0.95 &&
        viewport.scrollWidth <= viewport.clientWidth &&
        viewport.scrollHeight <= viewport.clientHeight
      );
    });
    assert.equal(await p.locator(".bay").count(), 130);
    const desk = await browser.newPage({
      viewport: { width: 390, height: 844 },
      timezoneId: "Asia/Tokyo",
    });
    await desk.clock.setFixedTime(new Date("2026-12-15T17:00:00Z"));
    await desk.route("**/api/demo", async (route) => {
      const response = await route.fetch();
      const json = await response.json();
      const sample = {
        ...json.data.rentals.find((r) => r.state === "active"),
        departure_date: null,
      };
      json.data.payments = [];
      json.data.rentals = [
        { ...sample, id: 1, space: 1, departure: "2026-12-15T17:00:00Z" },
        { ...sample, id: 2, space: 2, departure: "2026-12-16T04:59:00Z" },
        { ...sample, id: 3, space: 3, departure: null },
        { ...sample, id: 4, space: 4, departure: "2026-12-16T05:00:00Z" },
        {
          ...sample,
          id: 5,
          space: 5,
          state: "reserved",
          checked_in: null,
          arrival: "2026-12-14T17:00:00Z",
        },
        {
          ...sample,
          id: 6,
          space: 6,
          rate_plan: "standard",
          daily_rate: 30,
          billed_days: 2,
          price: 60,
          departure: "2026-12-16T18:01:00Z",
          state: "reserved",
          checked_in: null,
          arrival: "2026-12-15T18:00:00Z",
        },
        { ...sample, id: 7, space: 7, state: "closed" },
      ];
      await route.fulfill({ response, json });
    });
    await desk.goto(fictionalUrl);
    await desk.getByRole("button", { name: "Front desk" }).click();
    const ids = () => desk.locator(".deskRow strong").allTextContents();
    assert.deepEqual(await ids(), ["#5", "#6"]);
    assert.match(await desk.locator(".deskLate").innerText(), /^Late arrival/);
    await desk.locator(".deskRow").last().click();
    await desk.getByRole("button", { name: "Invoices & receipts" }).click();
    await desk
      .getByLabel("Document", { exact: true })
      .selectOption("Confirmation");
    await desk.locator(".docPreview img").first().waitFor();
    assert.match(
      await desk
        .locator(".docTools > [role=status]:not(.sentNotice)")
        .innerText(),
      /\$60\.00/,
    );
    assert.equal(
      await desk.locator(".docTools option[value=Receipt]").count(),
      0,
    );
    await desk.getByRole("button", { name: "‹ Back to stay" }).click();
    await desk.keyboard.press("Escape");
    assert(await desk.evaluate(() => document.body.scrollWidth <= 390));
    await desk.getByRole("button", { name: /^Departures/ }).click();
    assert.deepEqual(await ids(), ["#2"]);
    await desk.getByRole("button", { name: /^Overdue/ }).click();
    assert.deepEqual(await ids(), ["#1"]);
    await desk.locator(".deskRow").press("Enter");
    await desk.getByRole("dialog").waitFor();
    await desk.keyboard.press("Escape");
    await desk
      .getByRole("button", { name: "Find a space", exact: true })
      .click();
    await desk.locator(".availability").waitFor();
    await desk.close();
    console.log("Mobile and desktop checks passed");
  } catch (e) {
    console.log((await p.locator("body").innerText()).slice(-450));
    throw e;
  }
} finally {
  await browser.close();
}
