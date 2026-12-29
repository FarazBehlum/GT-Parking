import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
async function init() {
  const db = new PGlite();
  for (const f of [
    "demo/bootstrap.sql",
    "supabase/migrations/202612140001_lot.sql",
    "demo/seed.sql",
  ])
    await db.exec(readFileSync(process.cwd() + "/" + f, "utf8"));
  return db;
}
const cache = globalThis as typeof globalThis & { lot?: Promise<PGlite> };
async function withOfficeRows(database: Promise<PGlite>) {
  const db = await database;
  // Hot reload can reuse an already migrated in-memory database.
  if (
    (await db.query("select 1 from pg_namespace where nspname='gt_internal'"))
      .rows.length
  )
    return db;
  await db.exec(
    readFileSync(
      process.cwd() + "/supabase/migrations/20261215071844_stay_pricing.sql",
      "utf8",
    ),
  );
  await db.exec(
    readFileSync(
      process.cwd() + "/supabase/migrations/20261215144951_date_only_stays.sql",
      "utf8",
    ),
  );
  await db.exec(
    readFileSync(
      process.cwd() + "/supabase/migrations/20261214223631_office_rows.sql",
      "utf8",
    ),
  );
  await db.exec(
    readFileSync(
      process.cwd() + "/supabase/migrations/20261215151234_edit_stay_dates.sql",
      "utf8",
    ),
  );
  await db.exec(
    readFileSync(
      process.cwd() +
        "/supabase/migrations/20261215154153_reservation_details.sql",
      "utf8",
    ),
  );
  await db.exec(
    readFileSync(
      process.cwd() +
        "/supabase/migrations/20261215160133_customer_accounts.sql",
      "utf8",
    ),
  );
  await db.exec(
    readFileSync(
      process.cwd() + "/supabase/migrations/20261215210352_front_desk.sql",
      "utf8",
    ),
  );
  await db.exec(
    readFileSync(
      process.cwd() + "/supabase/migrations/20261215211908_monthly_parking.sql",
      "utf8",
    ),
  );
  await db.exec(
    readFileSync(
      process.cwd() +
        "/supabase/migrations/20261215214028_reservation_names.sql",
      "utf8",
    ),
  );
  await db.exec(
    readFileSync(
      process.cwd() +
        "/supabase/migrations/20261216021513_reservation_folio.sql",
      "utf8",
    ),
  );
  await db.exec(
    readFileSync(
      process.cwd() + "/supabase/migrations/20261216023706_lot_inspections.sql",
      "utf8",
    ),
  );
  await db.exec(
    readFileSync(
      process.cwd() +
        "/supabase/migrations/20261216024528_maintenance_incidents.sql",
      "utf8",
    ),
  );
  await db.exec(
    readFileSync(
      process.cwd() +
        "/supabase/migrations/20261216025518_performance_snapshot.sql",
      "utf8",
    ),
  );
  await db.exec(
    readFileSync(
      process.cwd() +
        "/supabase/migrations/20261216030429_team_permissions.sql",
      "utf8",
    ),
  );
  await db.exec(
    readFileSync(
      process.cwd() +
        "/supabase/migrations/20261216140156_private_implementations.sql",
      "utf8",
    ),
  );
  return db;
}
async function withDiscounts(pending: Promise<PGlite>) {
  const db = await pending;
  if (
    !(
      await db.query(
        "select 1 from information_schema.columns where table_schema='public' and table_name='rentals' and column_name='discounts'",
      )
    ).rows.length
  )
    await db.exec(
      readFileSync(
        process.cwd() +
          "/supabase/migrations/20261216153000_folio_discounts.sql",
        "utf8",
      ),
    );
  if (
    !(
      await db.query(
        "select 1 where to_regprocedure('gt_internal.extra_days(public.rentals,timestamptz)') is not null",
      )
    ).rows.length
  )
    await db.exec(
      readFileSync(
        process.cwd() +
          "/supabase/migrations/20261216160000_daily_overstay.sql",
        "utf8",
      ),
    );
  if (
    !(
      await db.query(
        "select 1 where to_regprocedure('gt_internal.lot_timeline()') is not null",
      )
    ).rows.length
  )
    await db.exec(
      readFileSync(
        process.cwd() + "/supabase/migrations/20261216170000_lot_timeline.sql",
        "utf8",
      ),
    );
  if (
    !(
      await db.query(
        "select 1 where strpos(pg_get_functiondef('gt_internal.parking_before_discounts(text,jsonb)'::regprocedure),'backdate')>0",
      )
    ).rows.length
  )
    await db.exec(
      readFileSync(
        process.cwd() +
          "/supabase/migrations/20261218003740_admin_backdated_checkout.sql",
        "utf8",
      ),
    );
  if (
    !(
      await db.query(
        "select 1 where strpos(pg_get_functiondef('gt_internal.inspect_lot(text,jsonb)'::regprocedure),'inspectionEmpty')>0",
      )
    ).rows.length
  )
    await db.exec(
      readFileSync(
        process.cwd() +
          "/supabase/migrations/20261218075730_inspection_mark_empty.sql",
        "utf8",
      ),
    );
  if (
    !(
      await db.query(
        "select 1 where strpos(pg_get_functiondef('gt_internal.parking_before_discounts(text,jsonb)'::regprocedure),'deleteEmployee')>0",
      )
    ).rows.length
  )
    await db.exec(
      readFileSync(
        process.cwd() +
          "/supabase/migrations/20261218160954_delete_unused_employee.sql",
        "utf8",
      ),
    );
  if (
    !(
      await db.query(
        "select 1 where to_regclass('public.document_links') is not null",
      )
    ).rows.length
  )
    await db.exec(
      readFileSync(
        process.cwd() +
          "/supabase/migrations/20261218201500_group_billing_links.sql",
        "utf8",
      ),
    );
  if (
    !(
      await db.query(
        "select 1 from information_schema.columns where table_schema='public' and table_name='rentals' and column_name='charges'",
      )
    ).rows.length
  )
    await db.exec(
      readFileSync(
        process.cwd() + "/supabase/migrations/20261218233000_extra_charges.sql",
        "utf8",
      ),
    );
  await db.exec(
    readFileSync(
      process.cwd() +
        "/supabase/migrations/20261221061212_manager_backdated_checkout.sql",
      "utf8",
    ),
  );
  await db.exec(
    readFileSync(
      process.cwd() +
        "/supabase/migrations/20261221225157_backdated_checkin.sql",
      "utf8",
    ),
  );
  await db.exec(
    readFileSync(
      process.cwd() +
        "/supabase/migrations/20261221234829_card_fee_at_payment.sql",
      "utf8",
    ),
  );
  await db.exec(
    readFileSync(
      process.cwd() + "/supabase/migrations/20261221235835_split_card_fee.sql",
      "utf8",
    ),
  );
  await db.exec(
    readFileSync(
      process.cwd() + "/supabase/migrations/20261222230000_undo_checkin.sql",
      "utf8",
    ),
  );
  // Replaying the older payment method list would reject third-party receipts.
  const { rows: methodRule } = await db.query(
    `select from pg_constraint where conname='payments_method_check'
      and pg_get_constraintdef(oid) like '%Third-party site%'`,
  );
  if (!methodRule.length)
    for (const file of [
      "20261222230300_wire_transfer.sql",
      "20261224200000_third_party_site.sql",
    ])
      await db.exec(
        readFileSync(process.cwd() + "/supabase/migrations/" + file, "utf8"),
      );
  await db.exec(
    readFileSync(
      process.cwd() +
        "/supabase/migrations/20261222230400_cancellation_letter.sql",
      "utf8",
    ),
  );
  await db.exec(
    readFileSync(
      process.cwd() +
        "/supabase/migrations/20261223200000_custom_daily_rate.sql",
      "utf8",
    ),
  );
  // Blocking a space checks for an online checkout in progress. The booking
  // tables can only be created once, so skip them after a hot reload.
  const { rows: booking } = await db.query(
    "select 1 where to_regclass('gt_internal.online_bookings') is not null",
  );
  for (const file of [
    ...(booking.length
      ? []
      : ["20261222001007_online_reservation_checkout.sql"]),
    "20261224060000_block_open_space.sql",
    "20261227010000_cancel_closed.sql",
    "20261229160000_customer_merge.sql",
    "20261229180000_combined_payment.sql",
  ])
    await db.exec(
      readFileSync(process.cwd() + "/supabase/migrations/" + file, "utf8"),
    );
  return db;
}
let ready: Promise<PGlite> | undefined;

// Demo stand-in for one-click email. It checks the request like a real send
// would and records it in team activity, but no message leaves this computer.
async function emailDocument(
  db: PGlite,
  p: { rental?: unknown; kind?: unknown; number?: unknown; to?: unknown },
) {
  const fail = (error: string) => Response.json({ error }, { status: 400 });
  if (process.env.NEXT_PUBLIC_LOCAL_TRIAL === "true")
    return fail("Direct email is not available in the desktop trial.");
  const rental = Number(p.rental);
  const to = typeof p.to === "string" ? p.to.trim() : "";
  if (
    to.length > 254 ||
    !/^[a-zA-Z0-9._%+'-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(to)
  )
    return fail("Enter one valid customer email address.");
  if (!Number.isInteger(rental) || rental < 1)
    return fail("Choose a parking stay.");
  const stay = await db.query<{ group_id: number | null; cancelled: boolean }>(
    "select group_id,state='cancelled' as cancelled from public.rentals r where id=$1 and (state<>'cancelled' or gt_internal.cancelled_at(r) is not null)",
    [rental],
  );
  if (!stay.rows.length) return fail("This stay is cancelled or missing.");
  // A group document uses the group's number (G and its first stay).
  const own = [String(rental).padStart(6, "0")];
  if (stay.rows[0].group_id)
    own.push("G" + String(stay.rows[0].group_id).padStart(6, "0"));
  const number = String(p.number ?? "");
  const parts = /^(CNF|INV|RCT)-(G?\d{6,})(-\d{2})?$/.exec(number);
  const expected =
    !!parts &&
    own.includes(parts[2]) &&
    stay.rows[0].cancelled === (p.kind === "Cancellation") &&
    (p.kind === "Confirmation"
      ? parts[1] === "CNF" && !parts[3]
      : p.kind === "Cancellation"
        ? parts[1] === "CNF" && !parts[3] && parts[2] === own[0]
        : p.kind === "Invoice"
          ? parts[1] === "INV"
          : p.kind === "Receipt" && parts[1] === "RCT" && parts[2] === own[0]);
  if (!expected) return fail("Reopen the stay and prepare the document again.");
  const { rows } = await db.query<{ created: string }>(
    `insert into public.events(employee,action,details)
     select auth.uid(),'emailDocument',jsonb_build_object(
       'rental',$1::int,'actorName',(select name from public.employees where id=auth.uid()),
       'document',$2::text,'number',$3::text,'recipient',$4::text,'delivered',false)
     returning created`,
    [rental, p.kind, number, to],
  );
  return Response.json({ data: { at: rows[0].created, delivered: false } });
}
// Only opt-in, disposable development servers identify as browser test targets.
export function GET(req: Request) {
  if (
    process.env.NODE_ENV !== "development" ||
    process.env.NEXT_PUBLIC_DEMO !== "true" ||
    process.env.GT_FICTIONAL_QA !== "1" ||
    !["localhost", "127.0.0.1"].includes(new URL(req.url).hostname)
  )
    return new Response(null, { status: 404 });
  return new Response("gt-fictional-qa", {
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST(req: Request) {
  if (
    process.env.NODE_ENV !== "development" ||
    process.env.NEXT_PUBLIC_DEMO !== "true" ||
    !["localhost", "127.0.0.1"].includes(new URL(req.url).hostname) ||
    req.headers.get("content-type") !== "application/json"
  )
    return new Response(null, { status: 404 });
  try {
    const { op, p } = await req.json();
    const db = await (ready ??= withDiscounts(
      withOfficeRows((cache.lot ??= init())),
    ));
    if (op === "customerHistory") {
      const result = await db.query(
        readFileSync(process.cwd() + "/tools/customer-history.sql", "utf8"),
        [p.customer],
      );
      return Response.json(result.rows[0]);
    }
    if (op === "emailDocument") return emailDocument(db, p);
    // Customer links open without an employee, like the hosted function.
    if (op === "sharedDocument") {
      const result = await db.query("select shared_document($1) as data", [
        String(p?.token ?? ""),
      ]);
      return Response.json(result.rows[0]);
    }
    const result = await db.query(
      op === "teamActivity"
        ? "select team_activity($1,$2) as data"
        : op === "performance"
          ? "select lot_performance($1,$2) as data"
          : op.startsWith("report")
            ? "select lot_reports($1,$2) as data"
            : op.startsWith("inspection")
              ? "select inspect_lot($1,$2) as data"
              : "select parking($1,$2) as data",
      [op, JSON.stringify(p)],
    );
    return Response.json(result.rows[0]);
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 400 });
  }
}
