import { execFileSync } from "node:child_process";
import {
  constants,
  openSync,
  fstatSync,
  readFileSync,
  closeSync,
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

// systemd 255 uses root-owned read-only mounts with one named ACL entry.
// Check the open descriptor, including actual group permissions behind the mask.
function checkMount(fd, directoryEntry) {
  const stat = fstatSync(fd);
  check(
    stat.uid === 0 &&
      stat.gid === 0 &&
      (stat.mode & 0o7777) === (directoryEntry ? 0o550 : 0o440),
  );
  execFileSync(
    "/usr/bin/python3",
    [
      "-I",
      "-S",
      "-c",
      `
import os, struct, sys
perm = int(sys.argv[1])
acl = os.getxattr(3, "system.posix_acl_access")
entries = list(struct.iter_unpack("<HHI", acl[4:]))
none = 0xffffffff
expected = [(1,perm,none),(2,perm,os.geteuid()),(4,0,none),(16,perm,none),(32,0,none)]
if acl[:4] != b"\\x02\\0\\0\\0" or entries != expected or not os.fstatvfs(3).f_flag & os.ST_RDONLY:
    sys.exit(1)
`,
      directoryEntry ? "5" : "4",
    ],
    { stdio: ["ignore", "ignore", "ignore", fd], env: {}, timeout: 3000 },
  );
}

// Only the dedicated Linux service may read the systemd credential mount.
export function readCredentials() {
  try {
    check(
      process.platform === "linux" &&
        process.geteuid() !== 0 &&
        process.env.CREDENTIALS_DIRECTORY === directory,
    );
    const dir = openSync(
      directory,
      constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW,
    );
    try {
      checkMount(dir, true);
    } finally {
      closeSync(dir);
    }
    return parseCredentials((name) => {
      const fd = openSync(
        directory + "/" + name,
        constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
      );
      try {
        const stat = fstatSync(fd);
        check(
          stat.isFile() &&
            stat.nlink === 1 &&
            stat.size > 0 &&
            stat.size <= 4096,
        );
        checkMount(fd, false);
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

// No default transport or listener. payment-receiver.mjs supplies both.
export function prepareReceiver({ credentials, db, request, onOutcome }) {
  const { merchant, location, token, signingKey } = credentials;
  check(typeof db?.transaction === "function");
  const getPayment = squareLookup({ merchant, location, token, request });
  const process = reconciler({ db, location, getPayment });
  const reconcile = async (event) => {
    let outcome = "failed";
    try {
      return (outcome = await process(event));
    } finally {
      onOutcome?.(event.eventId, outcome);
    }
  };
  return receiver({ merchant, location, signingKey, reconcile });
}
