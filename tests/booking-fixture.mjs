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

export const rehearsalSchema = readFileSync(
  new URL("./receiver-permissions.sql", import.meta.url),
  "utf8",
);
