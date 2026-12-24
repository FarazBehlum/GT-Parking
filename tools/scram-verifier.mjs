// Turns a database password from standard input into the statement that sets it as
// a one-way SCRAM verifier, so the password itself never reaches a command or log.
import { createHash, createHmac, pbkdf2Sync, randomBytes } from "node:crypto";
import { readFileSync, realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";

export function verifier(password, salt = randomBytes(16)) {
  // Printable ASCII needs no further normalization. Long random values only.
  if (!/^[!-~]{32,}$/.test(password)) throw Error("Unsupported password");
  const rounds = 4096;
  const salted = pbkdf2Sync(password, salt, rounds, 32, "sha256");
  const hmac = (text) => createHmac("sha256", salted).update(text).digest();
  const stored = createHash("sha256")
    .update(hmac("Client Key"))
    .digest("base64");
  return `SCRAM-SHA-256$${rounds}:${salt.toString("base64")}$${stored}:${hmac("Server Key").toString("base64")}`;
}

// Also true when started through a link to the release folder.
const entry = process.argv[1] ? realpathSync(process.argv[1]) : "";
if (import.meta.url === pathToFileURL(entry).href)
  console.log(
    `alter role gt_payment_receiver password '${verifier(readFileSync(0, "utf8").replace(/\r?\n$/, ""))}';`,
  );
