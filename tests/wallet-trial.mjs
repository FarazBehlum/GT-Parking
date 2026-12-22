import { fictionalUrl } from "./fictional.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: process.env.BROWSER || "msedge",
});
try {
  for (const wallet of [true, false]) {
    const page = await browser.newPage({
      viewport: { width: wallet ? 375 : 430, height: 812 },
      isMobile: true,
      hasTouch: true,
    });
    const calls = [],
      errors = [];
    page.on("pageerror", (error) => errors.push(error.message.slice(0, 100)));
    // Stub the iOS interface here. Only a physical device can test the native sheet.
    if (wallet)
      await page.addInitScript(() => {
        window.ApplePaySession = class {};
      });
    await page.route(
      "https://sandbox.web.squarecdn.com/v1/square.js",
      (route) =>
        route.fulfill({
          contentType: "application/javascript",
          body: `window.Square={payments:()=>({paymentRequest:q=>q,applePay:async(q)=>({tokenize:async()=>({status:"OK",token:"fictional-"+q.total.amount})})})}`,
        }),
    );
    await page.route("**/book/test/api", (route) => {
      const q = route.request().postDataJSON();
      calls.push(q);
      const response = {
        availability: { state: "available", cents: 3000 },
        hold: {
          token: "demo",
          expires: new Date(Date.now() + 900000).toISOString(),
          appId: "sandbox-fake",
          location: "test",
          cents: 3000,
        },
        pay: { state: "confirmed", cents: 3000, rental: 100 },
      };
      return route.fulfill({ json: response[q.op] });
    });
    await page.goto(fictionalUrl + "/book/test#" + "a".repeat(32), {
      timeout: 90000,
    });
    const btn = (name) => page.getByRole("button", { name });
    await btn(/Check availability/).click();
    await page.getByRole("checkbox").check();
    await btn(/Continue to test payment/).click();
    const pay = btn(wallet ? /Pay with Apple Pay/ : /Use Square’s test card/);
    await pay.waitFor({ timeout: 10000 });
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    assert.equal(calls.length, 2);
    await pay.click();
    await page.getByText(/TEST-000100/).waitFor({ timeout: 10000 });
    assert.deepEqual(
      calls.map((x) => x.op),
      ["availability", "hold", "pay"],
    );
    assert.equal(calls[1].email, undefined);
    assert.equal(calls[2].source, wallet ? "fictional-30.00" : undefined);
    assert.equal(calls[2].method, wallet ? "apple-pay" : "test-card");
    assert.equal(calls[2].cents, 3000);
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log("Mocked iOS wallet and test-card trials passed at phone sizes");
} finally {
  await browser.close();
}
