// Runs inside the final image via tests/release-image.sh, never against a site.
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";

const mode = process.argv[2];
assert(["disabled", "sandbox"].includes(mode));
assert.equal(process.env.GT_BOOKING_MODE || "disabled", mode);
assert.equal(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  "https://employees.example.invalid",
);
assert.equal(
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  "sb_publishable_fixture",
);
assert(!process.env.GT_POSTMARK_TOKEN);
assert.notEqual(process.getuid(), 0);
const sandbox = mode === "sandbox";
const local = (path, options) =>
  fetch("http://127.0.0.1:3000" + path, {
    redirect: "manual",
    signal: AbortSignal.timeout(5000),
    ...options,
  });

let home;
for (let attempt = 0; attempt < 40; attempt++) {
  try {
    home = await local("/");
    break;
  } catch {
    await delay(250);
  }
}
assert.equal(home?.status, 200, "staff app did not start");
assert(
  (await home.text()).includes("Employee email"),
  "employee sign-in missing",
);
assert.equal(home.headers.get("x-frame-options"), "DENY");
assert.equal((await local("/api/demo")).status, 404);
assert.equal((await local("/book/test")).status, 404);
assert.equal((await local("/icon.svg")).status, 200);
assert.match(await (await local("/robots.txt")).text(), /Disallow: \/\s*$/);
const document = await local("/d");
assert.equal(document.status, 200);
assert((await document.text()).includes("Your parking document"));

for (const suffix of ["", "?return=1"]) {
  const entry = await local("/book" + suffix);
  assert.equal(entry.status, 307);
  assert.equal(
    entry.headers.get("location"),
    "https://gttruckparking.com/#reserve",
  );
  const staff = await local("/book/sandbox" + suffix);
  assert.equal(staff.status, sandbox ? 200 : 404);
  if (sandbox) {
    assert(
      (await staff.text()).includes("Employee email"),
      "private gate missing",
    );
    assert.match(staff.headers.get("cache-control") || "", /no-store/);
  }
}
assert.equal((await local("/book/api?webhook")).status, 200);
const guest = await local("/book/api", {
  method: "POST",
  headers: {
    origin: "https://parking.example.invalid",
    "Content-Type": "application/json",
  },
  body: JSON.stringify({ op: "availability" }),
});
assert.equal(guest.status, sandbox ? 403 : 503);
console.log("Release image passed with booking mode " + mode);
