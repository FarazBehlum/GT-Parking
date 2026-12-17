import { fictionalUrl } from "./fictional.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";

const browser = await chromium.launch({ channel: process.env.BROWSER || "msedge" });
try {
  const pages = await Promise.all([browser.newPage(), browser.newPage()]);
  const url = fictionalUrl;
  const api = async (page, op, p = {}) => {
    const response = await page.request.post(url + "/api/demo", { data: { op, p } });
    return response.json();
  };
  await Promise.all(pages.map(async (page) => {
    await page.goto(url, { timeout: 90000 });
    await page.getByText("Fictional demo").waitFor({ timeout: 90000 });
    await page.getByRole("button", { name: "Space 2 Available", exact: true }).waitFor();
  }));
  const results = await Promise.all(pages.map((page, index) =>
    api(page, "reserve", {
      space: 2, price: 75, terms: "departure", name: "Session " + index,
      arrival: new Date(Date.now() + 3600000).toISOString(),
      departure: new Date(Date.now() + 7200000).toISOString()
    })
  ));
  const winner = results.find(x => x.data?.rental);
  try {
    assert.equal(results.filter(x => x.data?.rental).length, 1);
    assert.match(results.find(x => x.error).error, /already assigned/);
    await Promise.all(pages.map(async page => {
      const bay = page.getByRole("button", { name: "Space 2 Reserved", exact: true });
      await bay.waitFor({ timeout: 50000 });
      await bay.click();
      await page.getByRole("dialog").getByRole("button", { name: new RegExp("Session " + results.indexOf(winner)) }).waitFor();
    }));
    console.log("One reservation accepted, one rejected, both sessions show the same customer.");
  } finally {
    if (winner) await api(pages[0], "cancel", { rental: winner.data.rental, reason: "Demo test complete" });
  }
} finally {
  await browser.close();
}
