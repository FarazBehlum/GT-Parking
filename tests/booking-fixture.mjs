import { readdirSync, readFileSync } from "node:fs";
export async function bootstrapBookings(db) {
  await db.exec(readFileSync("demo/bootstrap.sql", "utf8"));
  await db.exec(`
create role service_role;
create table auth.sessions(id uuid primary key, user_id uuid,created_at timestamptz default now(),aal text,not_after timestamptz);
create function auth.jwt() returns jsonb language sql as $$ select current_setting('demo.jwt')::jsonb $$;
insert into auth.sessions(id,user_id,aal) select id,id,'aal1' from auth.users;
`);
  for (const file of readdirSync("supabase/migrations")
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    await db.exec(readFileSync("supabase/migrations/" + file, "utf8"));
    if (file.endsWith("_date_only_stays.sql"))
      await db.exec(readFileSync("demo/seed.sql", "utf8"));
  }
}

const receiverFile = (name) =>
  readFileSync(new URL("../deploy/receiver/" + name, import.meta.url), "utf8");
export const bookingPrint =
  "md5(pg_get_functiondef('gt_internal.online_booking(text,jsonb)'::regprocedure))";
// In real use the operator supplies the fingerprint from the rehearsed backup.
export const receiverInstall =
  "begin; select set_config('gt.expected_booking'," +
  bookingPrint +
  ",true);" +
  receiverFile("install.sql") +
  "commit;";
export const receiverUninstall =
  "begin;" + receiverFile("uninstall.sql") + "commit;";
export const receiverInstallOnly = receiverFile("install.sql");

const bookingFile = (name) =>
  readFileSync(new URL("../deploy/booking/" + name, import.meta.url), "utf8");
export const bookingInstallOnly = bookingFile("install.sql");
export const bookingInstall =
  "begin; select set_config('gt.expected_booking'," +
  bookingPrint +
  ",true);" +
  bookingInstallOnly +
  "commit;";
export const bookingUninstall =
  "begin;" + bookingFile("uninstall.sql") + "commit;";
export const bookingAlerts = "begin;" + bookingFile("alerts.sql") + "commit;";
