import { chromium } from "playwright";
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
  await p.goto("http://127.0.0.1:3001", { timeout: 90000 });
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
    assert.equal(await p.locator(".filters button").count(), 6);
    assert(await p.evaluate(() => document.body.scrollWidth <= 390));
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
    for (let i = 0; i < 6; i++) {
      await status.selectOption(String(i));
      const expected = Number(
        (await status.locator("option:checked").innerText()).match(
          /\((\d+)\)/,
        )[1],
      );
      assert.equal(await p.locator(".bay").count(), expected);
      assert.equal(await p.locator(".bay.s" + i).count(), expected);
    }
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
    await click("Find entrance");
    await p.waitForTimeout(300);
    assert(
      await p
        .locator(".viewport")
        .evaluate((e) => e.scrollLeft > 0 && e.scrollTop > 0),
    );
    await click("Space 113 Available");
    await click("Walk-in check-in");
    await p.locator("input[name=name]").fill("Phone demo");
    await click("Walk-in check-in");
    await click("Set agreed price");
    await p.locator("[name=price]").fill("55");
    await click("Set agreed price");
    await click("Record payment");
    await click("Record payment");
    await p.getByText("Balance $0.00").waitFor({ timeout: 5000 });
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
    console.log("Mobile and desktop checks passed");
  } catch (e) {
    console.log((await p.locator("body").innerText()).slice(-450));
    throw e;
  }
} finally {
  await browser.close();
}
