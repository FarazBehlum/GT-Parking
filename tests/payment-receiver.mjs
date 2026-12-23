// Startup, health and logging rules with fakes. Real Postgres is in postgres-payments.mjs.
import assert from "node:assert/strict";
import {
  check,
  checkHealth,
  databaseOptions,
  readSettings,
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
