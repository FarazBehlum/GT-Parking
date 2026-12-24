// Payment receiver startup. Runs only as gt-payment-receiver.service.
//   node tools/payment-receiver.mjs check    confirm Square and database access, write nothing
//   node tools/payment-receiver.mjs serve    run the same checks, then listen on loopback
//   node tools/payment-receiver.mjs health   tell the alert service whether it is working
import { readFileSync, realpathSync, renameSync, writeFileSync } from "node:fs";
import { once } from "node:events";
import { pathToFileURL } from "node:url";
import { prepareReceiver, readCredentials } from "./receiver-credentials.mjs";
import { squareLookup } from "./square-lookup.mjs";

export const databaseUser = "gt_payment_receiver";
const stateFile = "/run/gt-payment-receiver/state.json";
const maxFailures = 3;
const maxAge = 180000;

export class StartupError extends Error {}
const need = (ok, message) => {
  if (!ok) throw new StartupError(message);
};

// Settings hold no secrets. The host stays out of the public repository.
export function readSettings(env, read = readFileSync) {
  const host = env.GT_RECEIVER_DB_HOST;
  const port = Number(env.GT_RECEIVER_PORT);
  need(
    /^db\.[a-z0-9]{20}\.supabase\.co$/.test(host || "") &&
      Number.isInteger(port) &&
      port >= 1024 &&
      port <= 65535,
    "settings",
  );
  let ca;
  try {
    ca = read(env.GT_RECEIVER_DB_CA, "utf8");
  } catch {}
  need(/-----BEGIN CERTIFICATE-----/.test(ca || ""), "settings");
  return { host, port, ca };
}

// Two connections, always encrypted, certificate and host name verified.
export const databaseOptions = ({ host, ca, password, port = 5432 }) => ({
  host,
  port,
  user: databaseUser,
  database: "postgres",
  password,
  ssl: { ca, rejectUnauthorized: true, minVersion: "TLSv1.2" },
  max: 2,
  connectionTimeoutMillis: 5000,
  query_timeout: 12000,
  idleTimeoutMillis: 30000,
  application_name: "gt-payment-receiver",
});

export const database = (pool) => ({
  async transaction(work) {
    const client = await pool.connect();
    let broken;
    try {
      await client.query("begin");
      const result = await work(client);
      await client.query("commit");
      return result;
    } catch (error) {
      // Discard the connection. A lost reply must never reach a later payment.
      broken = error;
      await client.query("rollback").catch(() => {});
      throw error;
    } finally {
      client.release(broken);
    }
  },
});

// The login must reach exactly one privileged function and no table.
export async function checkDatabase(client) {
  const one = async (sql) => (await client.query(sql)).rows[0];
  const role = await one(`
    select session_user::text as login, current_user::text as active,
      rolsuper or rolbypassrls or rolcreaterole or rolcreatedb or rolreplication as powerful,
      exists(select from pg_catalog.pg_auth_members m where m.member=r.oid) as member,
      (select ssl from pg_catalog.pg_stat_ssl where pid=pg_catalog.pg_backend_pid()) as encrypted
    from pg_catalog.pg_roles r where rolname=current_user`);
  need(
    role.login === databaseUser &&
      role.active === databaseUser &&
      !role.powerful &&
      !role.member &&
      role.encrypted,
    "database login",
  );
  const { tables, routines } = await one(`
    select (select count(*)::int from pg_catalog.pg_class c
        join pg_catalog.pg_namespace n on n.oid=c.relnamespace
        where n.nspname not in ('pg_catalog','information_schema') and n.nspname !~ '^pg_(toast|temp)'
        and c.relkind in ('r','p','v','m','f') and has_schema_privilege(n.oid,'USAGE')
        and (has_any_column_privilege(c.oid,'SELECT,INSERT,UPDATE,REFERENCES')
          or has_table_privilege(c.oid,'DELETE,TRUNCATE,TRIGGER'))) as tables,
      (select coalesce(string_agg(n.nspname||'.'||p.proname,',' order by 1),'') from pg_catalog.pg_proc p
        join pg_catalog.pg_namespace n on n.oid=p.pronamespace
        where n.nspname not in ('pg_catalog','information_schema') and p.prosecdef
        and has_schema_privilege(n.oid,'USAGE') and has_function_privilege(p.oid,'EXECUTE')) as routines`);
  need(
    tables === 0 && routines === "gt_receiver.record_payment",
    "database permissions",
  );
}

// Reads Square and the database catalog. Records nothing.
export async function check({ credentials, pool, request }) {
  const { merchant, location, token } = credentials;
  try {
    await squareLookup({ merchant, location, token, request }).checkLocation();
  } catch {
    throw new StartupError("Square");
  }
  let client, broken;
  try {
    client = await pool.connect();
    await client.query("begin read only");
    await checkDatabase(client);
    await client.query("rollback");
  } catch (error) {
    broken = error;
    throw error instanceof StartupError ? error : new StartupError("database");
  } finally {
    client?.release(broken);
  }
}

// Logs the time, event ID and outcome only. No amounts, names, bodies or error text.
export async function serve({ credentials, pool, request, port, log, save }) {
  await check({ credentials, pool, request });
  let failures = 0;
  const beat = () => save({ at: Date.now(), failures });
  const server = prepareReceiver({
    credentials,
    db: database(pool),
    request,
    onOutcome(eventId, outcome) {
      failures = outcome === "failed" ? failures + 1 : 0;
      log({ time: new Date().toISOString(), event: eventId, outcome });
      beat();
    },
  });
  server.listen(port, "127.0.0.1");
  await once(server, "listening");
  beat();
  const timer = setInterval(beat, 60000);
  return {
    server,
    async stop() {
      clearInterval(timer);
      await new Promise((done) => {
        server.close(done);
        server.closeIdleConnections();
      });
      await pool.end();
    },
  };
}

export function checkHealth(state, now = Date.now()) {
  need(
    Number.isInteger(state?.at) &&
      now - state.at <= maxAge &&
      state.at - now <= 5000,
    "not running",
  );
  need(state.failures < maxFailures, "repeated payment failures");
}

// The booking page answers on loopback only. It reports a stopped page, database
// or cleanup, or repeated Square refusals.
export async function checkBooking(url, request) {
  need(
    /^http:\/\/127\.0\.0\.1:\d{4,5}\/book\/api\?health$/.test(url),
    "settings",
  );
  let ok = false;
  try {
    const response = await request(url, {
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    });
    ok = response.ok;
    await response.body?.cancel();
  } catch {}
  need(ok, "booking page not working");
}

// Checks in with Healthchecks.io (D-102). It emails the owner when a failure is
// reported or check-ins stop. Sends no body, payment or customer details.
export async function reportHealth({ state, url, request, now, booking }) {
  need(
    /^https:\/\/hc-ping\.com\/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(
      url || "",
    ),
    "alert address",
  );
  let problem;
  try {
    checkHealth(state, now);
    if (booking) await checkBooking(booking, request);
  } catch (error) {
    problem = error.message;
  }
  let sent = false;
  try {
    const response = await request(url + (problem ? "/fail" : ""), {
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    });
    sent = response.ok;
    await response.body?.cancel();
  } catch {}
  need(!problem, problem + (sent ? "" : ". Alert not sent"));
  need(sent, "alert service unreachable");
}

async function main(mode) {
  need(
    ["check", "serve", "health"].includes(mode),
    "Use check, serve or health",
  );
  if (mode === "health") {
    let state;
    try {
      state = JSON.parse(readFileSync(stateFile, "utf8"));
    } catch {}
    let url;
    try {
      url = readFileSync(
        process.env.CREDENTIALS_DIRECTORY + "/alert-url",
        "utf8",
      ).trim();
    } catch {}
    return reportHealth({
      state,
      url,
      request: fetch,
      booking: process.env.GT_BOOKING_HEALTH_URL,
    });
  }
  const credentials = readCredentials();
  const settings = readSettings(process.env);
  const { default: pg } = await import("pg");
  const pool = new pg.Pool(
    databaseOptions({
      ...settings,
      port: 5432,
      password: credentials.password,
    }),
  );
  // A dropped idle connection is replaced on the next payment.
  pool.on("error", () => {});
  const parts = { credentials, pool, request: fetch };
  if (mode === "check") {
    try {
      await check(parts);
    } finally {
      await pool.end();
    }
    return console.log(
      "Square and database access confirmed. Nothing was written.",
    );
  }
  const { stop } = await serve({
    ...parts,
    port: settings.port,
    log: (entry) => console.log(JSON.stringify(entry)),
    save(state) {
      try {
        writeFileSync(stateFile + ".new", JSON.stringify(state), {
          mode: 0o600,
        });
        renameSync(stateFile + ".new", stateFile);
      } catch {
        // Losing the state file must not stop payments. The health check reports it.
      }
    },
  });
  console.log("Payment receiver ready");
  for (const signal of ["SIGTERM", "SIGINT"])
    process.once(signal, () => stop().then(() => process.exit(0)));
}

// Also true when started through a link to the release folder.
const entry = process.argv[1] ? realpathSync(process.argv[1]) : "";
if (import.meta.url === pathToFileURL(entry).href)
  main(process.argv[2]).catch((error) => {
    // Only this program's own short labels. Library errors may name hosts or values.
    console.error(
      (process.argv[2] === "health"
        ? "Payment receiver problem: "
        : "Payment receiver stopped: ") +
        (error instanceof StartupError ||
        /^Receiver credentials/.test(error.message)
          ? error.message
          : "unexpected error"),
    );
    process.exit(1);
  });
