import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import {
  parseCredentials,
  prepareReceiver,
} from "../tools/receiver-credentials.mjs";

export const fixture = {
  "production-merchant": "fixture",
  "production-location": "test-location",
  "production-token": "fictional-access-token",
  "production-signature": "fictional-signing-key",
  "receiver-db-password": "fictional-test-password",
};
export function testCredentials() {
  const config = readFileSync(
    new URL("../deploy/receiver-credentials.conf.example", import.meta.url),
    "utf8",
  );
  assert.deepEqual(
    config.split(/\r?\n/).filter((l) => l.startsWith("LoadCredential")),
    Object.keys(fixture).map(
      (name) =>
        "LoadCredentialEncrypted=" +
        name +
        ":/etc/credstore.encrypted/gt-payment-receiver/" +
        name,
    ),
  );
  assert.doesNotMatch(config, /^(Environment|SetCredential|ExecStart)/m);
  const parse = (values) => parseCredentials((name) => values[name]);
  for (const name of Object.keys(fixture)) {
    for (const value of [
      undefined,
      "",
      "bad\nsecret",
      "  leading",
      "a".repeat(4097),
    ]) {
      assert.throws(() => parse({ ...fixture, [name]: value }), {
        message: "Receiver credentials unavailable",
      });
    }
  }
  assert.throws(
    () =>
      parseCredentials(() => {
        throw Error("private details");
      }),
    { message: "Receiver credentials unavailable" },
  );
  assert.throws(() =>
    parse({ ...fixture, "production-token": fixture["production-signature"] }),
  );
  assert.throws(() => parse({ ...fixture, "production-location": "../wrong" }));
  assert.throws(() => parse({ ...fixture, "production-signature": "short" }));
  const credentials = parseCredentials((name) => fixture[name] + "\n");
  assert.equal(credentials.token, fixture["production-token"]);
  assert.throws(() =>
    prepareReceiver({ credentials, db: { transaction() {} } }),
  );
  assert.throws(() =>
    prepareReceiver({ credentials, request: async () => {} }),
  );
  console.log("Credential validation and missing dependency checks passed");
  return credentials;
}
