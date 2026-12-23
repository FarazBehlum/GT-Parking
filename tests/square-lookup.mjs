import assert from "node:assert/strict";
import { squareLookup } from "../tools/square-lookup.mjs";

const site = {
  id: "lot",
  merchant_id: "shop",
  status: "ACTIVE",
  currency: "USD",
};
const payment = {
  id: "p1",
  location_id: "lot",
  status: "COMPLETED",
  order_id: "o1",
  note: "private",
  card_details: {},
  buyer_email_address: "demo@example.com",
};
const config = { merchant: "shop", location: "lot", token: "fictional" };
assert.throws(() => squareLookup(config));
const calls = [];
let reply;
const lookup = squareLookup({
  ...config,
  request: async (url, opts) => {
    calls.push({ url, opts });
    return reply(url);
  },
});
const good = (url) =>
  Response.json(url.endsWith("/lot") ? { location: site } : { payment });
reply = good;
const result = await lookup("p1");
assert.equal(result.id, "p1");
assert.equal(result.note, undefined);
assert.ok(!("card_details" in result || "buyer_email_address" in result));
assert.deepEqual(
  calls.map((c) => c.url),
  [
    "https://connect.squareup.com/v2/locations/lot",
    "https://connect.squareup.com/v2/payments/p1",
  ],
);
for (const { opts } of calls) {
  assert.equal(opts.method, "GET");
  assert.equal(opts.redirect, "error");
  assert.equal(opts.cache, "no-store");
  assert.equal(opts.credentials, "omit");
  assert.equal(opts.headers.Authorization, "Bearer fictional");
  assert.equal(opts.headers["Square-Version"], "2026-12-16");
  assert.ok(opts.signal instanceof AbortSignal);
}
assert.equal(calls[0].opts.signal, calls[1].opts.signal);
const failure = { message: "Square verification unavailable" };
for (const value of ["../p", "p?x", "p/1", "", null])
  await assert.rejects(lookup(value), failure);
assert.equal(calls.length, 2);
for (const patch of [
  { merchant_id: "other" },
  { status: "INACTIVE" },
  { id: "elsewhere" },
  { currency: "CAD" },
]) {
  calls.length = 0;
  reply = () => Response.json({ location: { ...site, ...patch } });
  await assert.rejects(lookup("p1"), failure);
  assert.equal(calls.length, 1);
}
for (const bad of [
  ...[301, 401, 403, 404, 429, 500].map(
    (status) => () => new Response(null, { status }),
  ),
  () => Response.json({ payment, errors: [{ detail: "never log" }] }),
  () =>
    new Response("not JSON", {
      headers: { "Content-Type": "application/json" },
    }),
  () => Response.json({ payment, padding: "a".repeat(262145) }),
  () => new Response("private"),
  () => {
    throw Error("fictional token or private provider details");
  },
  ...[
    { id: "other" },
    { location_id: "wrong" },
    { status: "UNKNOWN" },
    { order_id: "../" },
  ].map((patch) => () => Response.json({ payment: { ...payment, ...patch } })),
]) {
  reply = (url) => (url.endsWith("/lot") ? good(url) : bad());
  await assert.rejects(lookup("p1"), failure);
}
console.log(
  "Square lookup identity, request limits, redaction and failure checks passed",
);
