import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { once } from "node:events";
import { receiver } from "../tools/production-receiver.mjs";

assert.throws(() => receiver({}));
const signingKey = "fictional-only";
const server = receiver({ signingKey, merchant: "shop", location: "lot" });
server.listen(0, "127.0.0.1");
await once(server, "listening");
const route = "/book/api?webhook";
const event = {
  event_id: "demo", merchant_id: "shop", type: "payment.created",
  data: { type: "payment", id: "p", object: { payment: { id: "p", location_id: "lot" } } },
};
const body = JSON.stringify(event, null, 2);
const sign = (raw, path = route) => createHmac("sha256", signingKey)
  .update("https://book.gttruckparking.com" + path + raw).digest("base64");
async function check(status, raw, sig = sign(raw), path = route) {
  const response = await fetch("http://127.0.0.1:" + server.address().port + path, {
    method: "POST", body: raw, headers: { "x-square-hmacsha256-signature": sig },
  });
  assert.equal(response.status, status);
  assert.equal(await response.text(), "");
}
try {
  await check(503, body);
  await check(503, body);
  await check(503, body.replace("created", "updated"));
  await check(403, body + " ", sign(body));
  await check(403, body, sign(body, "/book/api"));
  await check(403, body, "");
  await check(403, body.replace("shop", "elsewhere"));
  await check(403, body.replace("lot", "elsewhere"));
  await check(400, body.replace("payment.created", "refund.created"));
  await check(400, body.replace('"p"', '"other"'));
  await check(400, "{");
  await check(413, "x".repeat(131073));
  await check(404, body, sign(body), "/book/api?webhook=");
  console.log("Closed receiver checks passed");
} finally {
  server.close();
}
