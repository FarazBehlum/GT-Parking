import {
  constants,
  openSync,
  fstatSync,
  readFileSync,
  closeSync,
  lstatSync,
} from "node:fs";
import { squareLookup } from "./square-lookup.mjs";
import { reconciler } from "./payment-reconciliation.mjs";
import { receiver } from "./production-receiver.mjs";

const directory = "/run/credentials/gt-payment-receiver.service";
const files = [
  "production-merchant",
  "production-location",
  "production-token",
  "production-signature",
  "receiver-db-password",
];
function check(ok) {
  if (!ok) throw Error("Receiver credentials unavailable");
}

// Only the dedicated Linux service may read the systemd credential mount.
export function readCredentials() {
  try {
    check(
      process.platform === "linux" &&
        process.geteuid() !== 0 &&
        process.env.CREDENTIALS_DIRECTORY === directory,
    );
    const dir = lstatSync(directory);
    check(dir.isDirectory() && !(dir.mode & 0o022));
    return parseCredentials((name) => {
      const fd = openSync(
        directory + "/" + name,
        constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
      );
      try {
        const stat = fstatSync(fd);
        check(
          stat.isFile() &&
            stat.uid === process.geteuid() &&
            stat.nlink === 1 &&
            (stat.mode & 0o777) === 0o400 &&
            stat.size > 0 &&
            stat.size <= 4096,
        );
        return readFileSync(fd, "utf8");
      } finally {
        closeSync(fd);
      }
    });
  } catch {
    check(false);
  }
}

export function parseCredentials(read) {
  try {
    const values = files.map((name) => {
      const raw = read(name);
      check(typeof raw === "string" && raw.length <= 4096);
      const value = raw.replace(/\r?\n$/, "");
      check(/^[!-~]+$/.test(value));
      return value;
    });
    const [merchant, location, token, signingKey, password] = values;
    check([merchant, location].every((v) => /^[A-Za-z0-9_-]{1,128}$/.test(v)));
    check(
      new Set(values).size === values.length &&
        [token, signingKey, password].every((v) => v.length >= 16),
    );
    return Object.freeze({ merchant, location, token, signingKey, password });
  } catch {
    check(false);
  }
}

// No automatic startup, database connection, default HTTP transport or listener.
export function prepareReceiver({ credentials, db, request }) {
  const { merchant, location, token, signingKey } = credentials;
  check(typeof db?.transaction === "function");
  const getPayment = squareLookup({ merchant, location, token, request });
  const reconcile = reconciler({ db, location, getPayment });
  return receiver({ merchant, location, signingKey, reconcile });
}
