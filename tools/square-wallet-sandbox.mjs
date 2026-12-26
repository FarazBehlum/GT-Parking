// Opt-in, temporary Apple Pay trial. Only a local Unix socket can reach this
// worker. Its entirely fictional lot lives in memory and has no Supabase client.
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import {
  readFileSync,
  readdirSync,
  statSync,
  existsSync,
  unlinkSync,
} from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { formatInTimeZone } from "date-fns-tz";
import { onlineRates, taxedRates, vehicleTypes } from "../app/book/options.ts";

const directory = join(homedir(), ".config", "gt-parking");
const socketPath = join(directory, "wallet-test.sock");
const readPrivate = (name) => {
  const file = join(directory, name);
  if ((statSync(file).mode & 0o077) !== 0)
    throw Error("Expected owner-only test settings.");
  return JSON.parse(readFileSync(file, "utf8"));
};
const cfg = readPrivate("square-sandbox.json");
const trial = readPrivate("wallet-test.json");
if (
  cfg.mode !== "sandbox" ||
  !cfg.location ||
  !cfg.token ||
  !/^sandbox-sq0idb-[A-Za-z0-9_-]+$/.test(trial.appId) ||
  !/^[a-f0-9]{32}$/.test(trial.invite) ||
  !Number.isSafeInteger(trial.until) ||
  trial.until > Date.now() + 8 * 86400000 ||
  trial.until <= Date.now()
)
  throw Error("Invalid or expired wallet test configuration.");
process.umask(0o077);
const db = new PGlite();
await db.exec(readFileSync("demo/bootstrap.sql", "utf8"));
await db.exec(`
create role service_role;
create table auth.sessions(id uuid primary key,user_id uuid,created_at timestamptz default now(),aal text,not_after timestamptz);
create function auth.jwt() returns jsonb language sql as $$ select current_setting('demo.jwt')::jsonb $$;
insert into auth.sessions(id,user_id,aal) select id,id,'aal1' from auth.users;
`);
for (const name of readdirSync("supabase/migrations")
  .filter((n) => n.endsWith(".sql"))
  .sort()) {
  await db.exec(readFileSync(join("supabase/migrations", name), "utf8"));
  if (name.endsWith("_date_only_stays.sql"))
    await db.exec(readFileSync("demo/seed.sql", "utf8"));
}
const actor = randomUUID();
await db.query("insert into auth.users(id) values($1)", [actor]);
await db.query(
  "insert into employees(id,name,role) values($1,'Online reservations','disabled')",
  [actor],
);
await db.exec("set role service_role");
const booking = async (op, p) =>
  (await db.query("select public.online_booking($1,$2) as result", [op, p]))
    .rows[0].result;
async function square(path, body) {
  const r = await fetch(
    "https://connect.squareupsandbox.com/v2/payments" + path,
    {
      method: body ? "POST" : "GET",
      redirect: "error",
      signal: AbortSignal.timeout(10000),
      headers: {
        "Square-Version": "2026-12-16",
        Authorization: "Bearer " + cfg.token,
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
    },
  );
  const data = await r.json();
  if (!r.ok || !data.payment) throw Error("Square Sandbox request failed");
  return data.payment;
}
const busy = new Set();
let attempts = 0,
  holds = 0;
const fail = (error, status = 400) => ({ status, body: { error } });
async function handle(q) {
  if (Date.now() >= trial.until || q?.invite !== trial.invite)
    return fail(
      "Open your complete test link in Safari. The link may have expired.",
      403,
    );
  const { op, token, arrival, departure, plan } = q;
  if (op === "availability" || op === "hold") {
    if (
      !Object.hasOwn(onlineRates, plan) ||
      typeof plan !== "string" ||
      ![arrival, departure].every(
        (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v),
      )
    )
      return fail("Check the dates and plan.");
    const rates = taxedRates(
      formatInTimeZone(new Date(), "America/New_York", "yyyy-MM-dd"),
    );
    const dates = { arrival, departure, plan, rates };
    const quote = await booking("availability", dates);
    if (op === "availability") return { body: quote };
    if (
      q.accepted !== true ||
      quote.state !== "available" ||
      quote.cents !== q.cents ||
      !vehicleTypes.includes(q.vehicle)
    )
      return fail("Check the dates and price again.");
    if (++holds > 60)
      return fail("This trial has reached its reservation limit.", 429);
    const code = randomUUID();
    const guest = {
      name: "Alex Driver",
      vehicle: q.vehicle,
      email: "alex@example.com",
      plate: "DEMO-" + code.slice(0, 8),
      phone: "555" + String(1000000 + holds),
    };
    const hold = await booking("hold", {
      ...dates,
      actor,
      token: code,
      guest,
      cents: quote.cents,
    });
    if (hold.cents !== quote.cents)
      return fail("Start over to check availability.");
    return {
      body: {
        token: code,
        expires: hold.expires,
        cents: hold.cents,
        appId: trial.appId,
        location: cfg.location,
      },
    };
  }
  if (
    op !== "pay" ||
    typeof token !== "string" ||
    !/^[a-f0-9-]{36}$/.test(token)
  )
    return fail("Invalid test booking.");
  if (busy.has(token)) return fail("This test payment is being verified.", 409);
  busy.add(token);
  try {
    const status = () => booking("status", { token });
    const h = await status();
    if (h.state === "confirmed") return { body: h };
    if (
      h.state !== "pending" ||
      Date.parse(h.expires) <= Date.now() + 5000 ||
      h.cents !== q.cents
    )
      return fail("The test hold has ended. Select your dates again.", 409);
    const source = q.method === "test-card" ? "cnon:card-nonce-ok" : q.source;
    if (
      q.method !== "test-card" &&
      (q.method !== "apple-pay" ||
        typeof source !== "string" ||
        !/^\S{10,1024}$/.test(source))
    )
      return fail("No Apple Pay payment token was received.");
    if (++attempts > 40)
      return fail("This trial has reached its payment limit.", 429);
    const result = await square("", {
      source_id: source,
      idempotency_key: token,
      reference_id: token,
      location_id: cfg.location,
      amount_money: { amount: h.cents, currency: "USD" },
      autocomplete: true,
      note: "GT Parking fictional reservation test",
    });
    const paid = await square("/" + encodeURIComponent(result.id));
    if (
      paid.id !== result.id ||
      paid.status !== "COMPLETED" ||
      paid.location_id !== cfg.location ||
      paid.reference_id !== token ||
      !paid.order_id ||
      paid.total_money?.currency !== "USD" ||
      paid.total_money?.amount !== h.cents
    )
      return fail("Square could not verify this test payment.", 409);
    await booking("attach", {
      token,
      order: paid.order_id,
      link: "test-" + token,
    });
    await booking("paid", {
      order: paid.order_id,
      payment: paid.id,
      cents: paid.total_money.amount,
      currency: paid.total_money.currency,
    });
    const done = await status();
    if (done.state !== "confirmed")
      return fail("This test stay needs review.", 409);
    return { body: done };
  } finally {
    busy.delete(token);
  }
}

if (existsSync(socketPath)) {
  if (!statSync(socketPath).isSocket()) throw Error("Unexpected socket path.");
  unlinkSync(socketPath);
}
const server = createServer(async (req, res) => {
  const respond = ({ status = 200, body }) => {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(body));
  };
  try {
    let raw = "";
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > 4096) return respond(fail("Invalid request.", 413));
    }
    respond(await handle(JSON.parse(raw)));
  } catch {
    respond(
      fail(
        "The Sandbox could not complete the test. Start again with new dates or try the test card.",
        502,
      ),
    );
  }
});
server.listen(socketPath);
setTimeout(
  () =>
    server.close(async () => {
      await db.close();
      process.exit(0);
    }),
  Math.max(1, trial.until - Date.now()),
);
