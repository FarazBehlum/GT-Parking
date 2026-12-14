# GT Truck Parking

Employee operations for a single 130-space truck lot in Pompano Beach, Florida. The parking map opens first. Search by space, name, phone or plate. Use the dashboard for receipts, expenses and departures.

## Local demo

Use Node 24, npm and a fresh checkout. Run `npm ci` then `npm test`. Copy .env.example to .env.local and set NEXT_PUBLIC_DEMO=true with both Supabase values empty. Run `npm run dev -- -H 127.0.0.1 -p 3001` and open http://127.0.0.1:3001. Run `node tests/phone.mjs` with Edge installed on a fresh demo. Run `node tests/concurrency.mjs` to race two browser sessions for one space and check both display the same reservation within the refresh window. These tests use one fictional operator and an embedded database. Repeat with separate staff accounts against staging before rollout.

The demo bypasses sign-in only in development and uses an in-memory PGlite database seeded with fictional records. Restart to reset it. Keep it on loopback. Never enter live records in this mode.

## Supabase setup

1. Create an isolated Supabase project. Disable public signups. Apply [the migration](supabase/migrations/202612140001_lot.sql) once in the SQL editor to a fresh database. Never run demo SQL there.
2. Create an employee in Supabase Auth. Substitute that user's UUID and name in the bootstrap statement below and run in the SQL editor.
3. Set NEXT_PUBLIC_DEMO=false, NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in .env.local or the deployment environment. Keep service keys out of the app. Run `npm run build` and `npm start`.
4. Sign in as the administrator. Invite other users via Supabase Auth and grant access by UUID in Settings. Verify staff cannot edit the layout, correct receipts or change employee roles. Test two concurrent booking attempts in staging before going live.

```sql
insert into public.employees (id,name,role) values ('REPLACE_WITH_AUTH_UUID','First administrator','admin');
```

## Operations

Select a bay to check in or reserve it. Add payments from the stay. Use Adjust on the original receipt to reverse a mistake or record a refund, then enter any replacement separately. These entries do not initiate transfers. Never enter card details. Review any retained payment after cancellation.

[Requirements](docs/requirements.md) · [Decisions](docs/decisions.md) · [Migration review](docs/import.md) · [Changes](CHANGELOG.md)
