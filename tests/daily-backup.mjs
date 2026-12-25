// The daily backup runner, with a fake backup tool, a local alert server and
// throwaway folders. Nothing here reads the live database or the internet.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { alertAddress, daily, waitForUpload } from "../tools/daily-backup.mjs";

const work = mkdtempSync(join(tmpdir(), "gt-daily-"));
const pings = [];
let refuse = 0;
const server = createServer((request, response) => {
  let body = "";
  request.on("data", (d) => (body += d));
  request.on("end", () => {
    pings.push(request.method + " " + request.url + " " + body);
    response.statusCode = refuse-- > 0 ? 500 : 200;
    response.end("OK");
  });
});
await new Promise((done) => server.listen(0, "127.0.0.1", done));
const address = `http://127.0.0.1:${server.address().port}/check`;

let number = 0;
async function run({ outcomes = ["pass"], address: to = address, copy } = {}) {
  const home = join(work, String(++number));
  mkdirSync(home);
  pings.length = 0;
  const copied = [];
  let attempts = 0;
  const ok = await daily({
    home,
    address: to,
    wait: 0,
    print: () => {},
    // Same words as tools/live-backup.mjs.
    backup: async () => {
      const outcome = outcomes[attempts++];
      const folder = join(home, "2026-12-24T02-00-0" + attempts + "Z");
      if (outcome === "changed")
        throw Error("Records changed during the backup.");
      mkdirSync(folder);
      writeFileSync(join(folder, "backup.json.gz"), "fictional");
      const saved = `Saved ${folder} (1 KB)\n`;
      return outcome === "untested"
        ? saved
        : saved +
            "Restore test passed: 1 tables\n9 customers. Every row matched.\n";
    },
    copy: async (folder) => {
      copied.push(folder);
      await copy?.();
    },
  });
  return {
    ok,
    attempts,
    copied,
    home,
    log: readFileSync(join(home, "daily-log.txt"), "utf8"),
  };
}

try {
  // A good day: one backup, one copy, one plain success signal.
  let r = await run();
  assert.equal(r.ok, true);
  assert.deepEqual(pings, ["POST /check "]);
  assert.deepEqual(r.copied, [join(r.home, "2026-12-24T02-00-01Z")]);
  assert.match(r.log, /passed its restore test/);
  assert.doesNotMatch(r.log, /customers/);
  assert(!r.log.includes(address), "The alert address reached the log");

  // Staff saving during a backup only causes another try.
  r = await run({ outcomes: ["changed", "changed", "pass"] });
  assert.deepEqual([r.ok, r.attempts], [true, 3]);
  assert.deepEqual(pings, ["POST /check "]);

  // Three failures raise the alert, with no details in it.
  r = await run({ outcomes: ["changed", "changed", "changed"] });
  assert.deepEqual([r.ok, r.attempts, r.copied.length], [false, 3, 0]);
  assert.deepEqual(pings, ["POST /check/fail "]);

  // A saved file without a passed restore test is never a success.
  r = await run({ outcomes: ["untested", "untested", "untested"] });
  assert.equal(r.ok, false);
  assert.deepEqual(pings, ["POST /check/fail "]);

  // A failed off-PC copy alerts too, without repeating the live read.
  r = await run({
    copy: () => {
      throw Error("OneDrive is not running");
    },
  });
  assert.deepEqual([r.ok, r.attempts], [false, 1]);
  assert.deepEqual(pings, ["POST /check/fail "]);
  assert.match(r.log, /OneDrive is not running/);

  // A busy alert service is tried again.
  refuse = 2;
  r = await run();
  assert.equal(r.ok, true);
  assert.equal(pings.length, 3);
  // If it never answers, the run is not reported as fine.
  refuse = 9;
  assert.equal((await run()).ok, false);
  refuse = 0;
  // Without an address the backup still runs, but the run is not called good.
  r = await run({ address: null });
  assert.deepEqual([r.ok, r.attempts, r.copied.length], [false, 1, 1]);

  // A stalled OneDrive is restarted once, and only after a fair wait.
  const upload = async (doneAt, restart) => {
    let clock = 0,
      restarts = 0;
    const lines = [];
    const result = await waitForUpload({
      uploaded: async () => doneAt({ clock, restarts }),
      restart: async () => {
        restarts++;
        await restart?.();
      },
      log: (line) => lines.push(line),
      sleep: async (ms) => (clock += ms),
      now: () => clock,
    }).then(
      () => "uploaded",
      (error) => error.message,
    );
    return { result, restarts, lines, minutes: clock / 60000 };
  };
  let u = await upload(({ clock }) => clock >= 60000);
  assert.deepEqual([u.result, u.restarts, u.lines], ["uploaded", 0, []]);
  u = await upload(({ restarts }) => restarts === 1);
  assert.deepEqual([u.result, u.restarts], ["uploaded", 1]);
  assert.match(u.lines.join(), /Restarting OneDrive/);
  u = await upload(() => false);
  assert.deepEqual(
    [u.result, u.restarts],
    ["OneDrive has not uploaded the encrypted copy", 1],
  );
  // The Windows task is stopped after an hour, before it could send an alert.
  assert(u.minutes <= 30, "The wait leaves no time for the alert");
  // A restart that fails still leaves OneDrive its second chance.
  u = await upload(
    ({ clock }) => clock >= 600000,
    () => {
      throw Error("private detail");
    },
  );
  assert.equal(u.result, "uploaded");
  assert.doesNotMatch(u.lines.join(), /private detail/);

  const id = "01234567-89ab-cdef-0123-456789abcdef";
  assert.equal(
    alertAddress(` https://hc-ping.com/${id}\n`),
    `https://hc-ping.com/${id}`,
  );
  for (const bad of [
    "",
    "https://example.com/" + id,
    `http://hc-ping.com/${id}`,
    `https://hc-ping.com/${id}/fail`,
  ])
    assert.throws(() => alertAddress(bad), /check-in address/);
  console.log("Daily backup runner passed");
} finally {
  server.close();
  rmSync(work, { recursive: true, force: true });
}
