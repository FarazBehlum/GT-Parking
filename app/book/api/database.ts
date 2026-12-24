import type { Pool } from "pg";

export type Database = { host: string; ca: string; password: string };
type Payload = Record<string, unknown>;

// The live booking page signs in as gt_booking_web, which can run one function
// and read no table. See deploy/booking/install.sql and D-104.
export const poolOptions = ({ host, ca, password }: Database, port = 5432) => ({
  host,
  port,
  user: "gt_booking_web",
  database: "postgres",
  password,
  ssl: { ca, rejectUnauthorized: true, minVersion: "TLSv1.2" as const },
  max: 4,
  connectionTimeoutMillis: 5000,
  query_timeout: 8000,
  idleTimeoutMillis: 30000,
  application_name: "gt-booking",
});

let shared: Promise<Pool> | undefined;
async function connect(database: Database, port?: number) {
  const { default: pg } = await import("pg");
  const pool = new pg.Pool(poolOptions(database, port));
  // A dropped idle connection is replaced on the next request.
  pool.on("error", () => {});
  return pool;
}

// One pool for the whole process. The settings never change while it runs.
export async function limitedCall(
  database: Database,
  op: string,
  p: Payload,
  port?: number,
) {
  const pool = await (shared ??= connect(database, port));
  const { rows } = await pool.query(
    "select gt_booking.request($1,$2::jsonb) as result",
    [op, JSON.stringify(p)],
  );
  return rows[0].result;
}

export async function closePool() {
  await (await shared)?.end();
  shared = undefined;
}
