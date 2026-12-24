// Startup, health and logging rules with fakes. Real Postgres is in postgres-payments.mjs.
import assert from "node:assert/strict";
import {
  check,
  checkHealth,
  databaseOptions,
  readSettings,
  reportHealth,
  serve,
} from "../tools/payment-receiver.mjs";
import { parseCredentials } from "../tools/receiver-credentials.mjs";
import { verifier } from "../tools/scram-verifier.mjs";
import { fixture } from "./receiver-credentials.mjs";

const cert = "-----BEGIN CERTIFICATE-----\nfictional";
const env = {
  GT_RECEIVER_DB_HOST: "db.aaaaaaaaaaaaaaaaaaaa.supabase.co",
  GT_RECEIVER_PORT: "3202",
  GT_RECEIVER_DB_CA: "ca",
};
const settings = (change, file = () => cert) =>
  readSettings({ ...env, ...change }, file);
assert.equal(settings().port, 3202);
for (const change of [
  { GT_RECEIVER_DB_HOST: undefined },
  { GT_RECEIVER_DB_HOST: "example.com" },
  { GT_RECEIVER_DB_HOST: env.GT_RECEIVER_DB_HOST + ".example.com" },
  { GT_RECEIVER_PORT: "80" },
  { GT_RECEIVER_PORT: "" },
])
  assert.throws(() => settings(change), { message: "settings" });
assert.throws(() => settings({}, () => "not a certificate"));
assert.throws(() =>
  settings({}, () => {
    throw Error("missing");
  }),
);
const options = databaseOptions({ host: "h", ca: cert, password: "p" });
assert.equal(options.ssl.rejectUnauthorized, true);
assert.equal(options.max, 2);

checkHealth({ at: 1000, failures: 2 }, 2000);
for (const state of [
  undefined,
  {},
  { at: 1000, failures: 0 },
  { at: 400000, failures: 0 },
])
  assert.throws(() => checkHealth(state, 200000), { message: "not running" });
assert.throws(() => checkHealth({ at: 1000, failures: 3 }, 2000), {
  message: "repeated payment failures",
});

// Alert check-ins: the plain address when healthy, /fail otherwise, never a body.
const url = "https://hc-ping.com/00000000-0000-4000-8000-000000000000";
const report = async (state, status = 200, address = url) => {
  const calls = [];
  const result = await reportHealth({
    state,
    url: address,
    now: 2000,
    request: async (target, options) => {
      assert.equal(options.body, undefined);
      assert.equal(options.redirect, "error");
      calls.push(target);
      if (!status) throw Error("private network detail");
      return new Response("OK", { status });
    },
  }).then(
    () => "ok",
    (error) => error.message,
  );
  return [result, ...calls];
};
const well = { at: 1000, failures: 0 };
assert.deepEqual(await report(well), ["ok", url]);
assert.deepEqual(await report(undefined), ["not running", url + "/fail"]);
assert.deepEqual(await report({ at: 1000, failures: 3 }), [
  "repeated payment failures",
  url + "/fail",
]);
for (const status of [0, 404, 500]) {
  assert.deepEqual(await report(well, status), [
    "alert service unreachable",
    url,
  ]);
  assert.deepEqual(await report(undefined, status), [
    "not running. Alert not sent",
    url + "/fail",
  ]);
}
for (const address of [
  null,
  "",
  url + "/fail",
  url.replace("https", "http"),
  url.replace("hc-ping.com", "example.com"),
])
  assert.deepEqual(await report(well, 200, address), ["alert address"]);

// The booking page is part of the same alert once its address is configured.
const page = "http://127.0.0.1:3201/book/api?health";
const withBooking = async (status, booking = page) => {
  const calls = [];
  const result = await reportHealth({
    state: well,
    url,
    now: 2000,
    booking,
    request: async (target) => {
      calls.push(target);
      if (target !== page) return new Response("OK");
      if (!status) throw Error("private network detail");
      return new Response("", { status });
    },
  }).then(
    () => "ok",
    (error) => error.message,
  );
  return [result, ...calls];
};
assert.deepEqual(await withBooking(200), ["ok", page, url]);
for (const status of [0, 404, 503])
  assert.deepEqual(await withBooking(status), [
    "booking page not working",
    page,
    url + "/fail",
  ]);
assert.deepEqual(
  await withBooking(200, "https://example.com/book/api?health"),
  ["settings", url + "/fail"],
);

assert.throws(() => verifier("short"));
assert.throws(() => verifier("x".repeat(40) + "'" + " "));
assert.match(
  verifier("x".repeat(40)),
  /^SCRAM-SHA-256\$4096:[A-Za-z0-9+/]{22}==\$[A-Za-z0-9+/]{43}=:[A-Za-z0-9+/]{43}=$/,
);

// Any failed check stops startup before the port opens or the database is used.
const credentials = parseCredentials((name) => fixture[name]);
const site = (change) => async () =>
  Response.json({
    location: {
      id: credentials.location,
      merchant_id: credentials.merchant,
      status: "ACTIVE",
      currency: "USD",
      ...change,
    },
  });
let connects = 0;
const pool = {
  connect: async () => {
    connects++;
    throw Error("private host detail");
  },
};
const never = () => assert.fail("Must not start");
for (const request of [
  site({ merchant_id: "someone-else" }),
  site({ status: "INACTIVE" }),
  async () => new Response("", { status: 401 }),
]) {
  await assert.rejects(check({ credentials, pool, request }), {
    message: "Square",
  });
}
assert.equal(connects, 0);
await assert.rejects(
  serve({
    credentials,
    pool,
    request: site(),
    port: 0,
    log: never,
    save: never,
  }),
  { message: "database" },
);
assert.equal(connects, 1);
console.log("Receiver settings, health, verifier and refusal to start passed");
