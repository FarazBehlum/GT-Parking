// Unattended daily backup of the hosted staff database.
//   node tools/daily-backup.mjs             back up, test, copy off the PC, check in
//   node tools/daily-backup.mjs connect     save the private alert address
//   node tools/daily-backup.mjs test-alert  fail on purpose, to test the email
// tools/live-backup.mjs does the read-only backup and its restore test. This
// adds retries, an encrypted OneDrive copy and a check-in with Healthchecks.io,
// which emails the owner after a failure or when no check-in arrives.
// If OneDrive stalls, it is restarted once before the run counts as failed.
// Nothing is ever deleted. The check-in carries no text.
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath, pathToFileURL } from "node:url";

const repo = dirname(dirname(fileURLToPath(import.meta.url)));
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const digest = (b) => createHash("sha256").update(b).digest("hex");

export function alertAddress(text) {
  const address = text.trim();
  if (
    !/^https:\/\/hc-ping\.com\/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(
      address,
    )
  )
    throw Error("That is not a Healthchecks.io check-in address");
  return address;
}

async function checkIn(address, wait) {
  for (let attempt = 1; ; attempt++)
    try {
      const { ok, status } = await fetch(address, {
        method: "POST",
        signal: AbortSignal.timeout(15000),
      });
      if (ok) return;
      throw Error("answer " + status);
    } catch (error) {
      // Leave the address out of the message.
      if (attempt === 4) throw Error("The alert service did not answer");
      await pause(wait);
    }
}

export async function daily({
  home,
  address,
  backup,
  copy,
  wait = 120000,
  attempts = 3,
  print = console.log,
}) {
  const log = (message) => {
    appendFileSync(
      join(home, "daily-log.txt"),
      new Date().toISOString() + " " + message + "\n",
    );
    print(message);
  };
  let ok = false;
  try {
    let folder;
    for (let attempt = 1; !folder; attempt++)
      try {
        const out = await backup();
        const saved = /^Saved (.+) \(\d+ KB\)\r?$/m.exec(out)?.[1];
        if (!saved || !/^Restore test passed: /m.test(out))
          throw Error("The backup did not pass its restore test");
        folder = saved;
      } catch (error) {
        log(`Try ${attempt} of ${attempts} failed: ${error.message}`);
        if (attempt === attempts)
          throw Error("No backup passed its restore test");
        await pause(wait);
      }
    log(basename(folder) + " passed its restore test");
    await copy(folder, log);
    log("Encrypted copy checked and uploaded to OneDrive");
    ok = true;
  } catch (error) {
    log("FAILED: " + error.message);
  }
  if (!address) {
    log(
      "FAILED: No alert address is saved. Run: node tools/daily-backup.mjs connect",
    );
    return false;
  }
  try {
    await checkIn(ok ? address : address + "/fail", Math.min(wait, 20000));
    log(ok ? "Checked in" : "Alert sent");
  } catch (error) {
    log("FAILED: " + error.message);
    return false;
  }
  return ok;
}

// OneDrive can stay open but stop uploading. Restarting it clears that.
export async function waitForUpload({
  uploaded,
  restart,
  log,
  sleep = pause,
  now = Date.now,
}) {
  // Five minutes, then a restart and up to 20 more. Windows stops the task
  // after an hour, so leave time for the backup before and the alert after.
  for (const minutes of [5, 20]) {
    const end = now() + minutes * 60000;
    while (now() < end) {
      if (await uploaded()) return;
      await sleep(15000);
    }
    if (minutes === 5) {
      log("OneDrive has not uploaded the copy. Restarting OneDrive");
      try {
        await restart();
      } catch {
        log("OneDrive did not restart. Still waiting for the upload");
      }
    }
  }
  throw Error("OneDrive has not uploaded the encrypted copy");
}

// Ask OneDrive to close, end it only if it is stuck, then open it again.
// It continues its uploads from where they were. No file is touched.
export function restartOneDrive(program) {
  execFileSync(
    "powershell.exe",
    [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      `$ErrorActionPreference='Stop'
$exe=$env:GT_ONEDRIVE
$name=[IO.Path]::GetFileNameWithoutExtension($exe)
$session=(Get-Process -Id $PID).SessionId
function Get-Running { @(Get-Process $name -ErrorAction SilentlyContinue | Where-Object { $_.SessionId -eq $session -and $_.Path -eq $exe }) }
if (Get-Running) {
  Start-Process $exe '/shutdown'
  $end=(Get-Date).AddSeconds(30)
  while ((Get-Running) -and (Get-Date) -lt $end) { Start-Sleep 1 }
  Get-Running | Stop-Process -Force
}
Start-Process $exe '/background'
$end=(Get-Date).AddSeconds(20)
while (-not (Get-Running)) { if ((Get-Date) -ge $end) { exit 1 }; Start-Sleep 1 }`,
    ],
    {
      stdio: "ignore",
      windowsHide: true,
      timeout: 120000,
      env: { ...process.env, GT_ONEDRIVE: program },
    },
  );
}

function liveBackup(env = process.env) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ["tools/live-backup.mjs"], {
      cwd: repo,
      env,
      windowsHide: true,
    });
    let out = "",
      problem = "";
    child.stdout.setEncoding("utf8").on("data", (d) => (out += d));
    child.stderr.setEncoding("utf8").on("data", (d) => (problem += d));
    child.on("error", reject);
    child.on("close", (code) =>
      code
        ? reject(
            Error(
              /^\w*Error.*$/m.exec(problem)?.[0].slice(0, 300) ||
                "exit code " + code,
            ),
          )
        : resolve(out),
    );
  });
}

// Uses the encryption key and OneDrive account that the owner already set up
// for the trial backups (README, Portable OneDrive backups).
async function oneDriveCopy(folder, log) {
  const offsite = join(
    process.env.LOCALAPPDATA,
    "GT Parking Backups",
    "Offsite",
  );
  const { accounts, decrypt } = createRequire(import.meta.url)(
    join(offsite, "offsite.cjs"),
  );
  const setting = (name) => readFileSync(join(offsite, name), "utf8").trim();
  const powershell = (code, env) =>
    execFileSync(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", code],
      {
        encoding: "utf8",
        windowsHide: true,
        timeout: 60000,
        env: { ...process.env, ...env },
      },
    ).trim();

  const account = accounts().find(
    (a) => digest(JSON.stringify(a)) === setting("account.sha256"),
  );
  if (!account) throw Error("The chosen OneDrive account is not signed in");
  const plain = readFileSync(join(folder, "backup.json.gz"));
  const recipient = setting("recipient.txt");
  if (!/^age1[a-z0-9]+$/.test(recipient))
    throw Error("The encryption key is missing");
  const sealed = execFileSync(
    join(offsite, "age", "age.exe"),
    ["-r", recipient],
    {
      input: plain,
      windowsHide: true,
      maxBuffer: 2 ** 30,
    },
  );
  const name = basename(folder) + ".json.gz.age";
  const target = join(account.folder, "GT Parking - Encrypted Live Backups");
  mkdirSync(target, { recursive: true });
  const file = join(target, name);
  if (existsSync(file)) throw Error("This encrypted copy already exists");
  writeFileSync(file + ".partial", sealed, { flag: "wx", flush: true });
  renameSync(file + ".partial", file);
  // Open the finished copy with the recovery key and compare it.
  if (digest(decrypt(file)) !== digest(plain))
    throw Error("The encrypted copy does not match the backup");
  // Windows reports 1, 2 or 3 once OneDrive has the file online.
  await waitForUpload({
    uploaded: () => {
      try {
        const state = powershell(
          "$f=(New-Object -ComObject Shell.Application).Namespace($env:GT_FOLDER);$f.ParseName($env:GT_FILE).ExtendedProperty('System.StorageProviderState')",
          { GT_FOLDER: target, GT_FILE: name },
        );
        return ["1", "2", "3"].includes(state);
      } catch {
        // Windows can stop answering while OneDrive is stuck.
        return false;
      }
    },
    restart: () =>
      restartOneDrive(
        join(process.env.LOCALAPPDATA, "Microsoft", "OneDrive", "OneDrive.exe"),
      ),
    log,
  });
}

async function main(action) {
  const home =
    process.env.GT_LIVE_BACKUPS || join(homedir(), "GT Parking Live Backups");
  const file = join(home, "alert-address.txt");
  if (action === "connect") {
    const ask = createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    const answer = await ask.question(
      "Paste the check-in address from Healthchecks.io, then press Enter: ",
    );
    ask.close();
    writeFileSync(file, alertAddress(answer) + "\n");
    console.log("Saved. Daily backups will check in there.");
    return true;
  }
  if (action !== undefined && action !== "test-alert")
    throw Error("Use no option, connect or test-alert");
  const test = action === "test-alert";
  return daily({
    home,
    address: existsSync(file) ? alertAddress(readFileSync(file, "utf8")) : null,
    // The backup tool refuses a OneDrive destination before it reads anything,
    // so this is a real failure that never touches the live database.
    backup: () =>
      liveBackup(
        test
          ? { ...process.env, GT_LIVE_BACKUPS: "onedrive-test" }
          : process.env,
      ),
    copy: oneDriveCopy,
    ...(test && { wait: 1000 }),
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href)
  main(process.argv[2]).then(
    (ok) => (process.exitCode = ok ? 0 : 1),
    (error) => {
      console.error(error.message);
      process.exitCode = 1;
    },
  );
