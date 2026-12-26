import { isIP } from "node:net";
import { createHmac, timingSafeEqual } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";

import { formatInTimeZone } from "date-fns-tz";
import { onlineRates, taxedRates, vehicleTypes, type Plan } from "../options";
import { limitedCall, type Database } from "./database";
import {
  alertEmail,
  confirmationEmail,
  office,
  type BookingAlert,
  type QueuedEmail,
} from "./email";
type Payload = Record<string, unknown>;
const bookingNote = "GT Parking online reservation";
type Settings = {
  origin: string;
  token: string;
  location: string;
  signing: string;
  cron: string;
  actor: string;
  square: string;
  db: string;
  secret: string;
  sandbox: boolean;
  // Live checkout signs in to the database with one limited login (D-104).
  // Sandbox has none and uses its isolated project's key.
  database: Database | null;
  // Stops new bookings. Customers already paying can still finish.
  paused: boolean;
  employees: { url: string; key: string } | null;
  // Postmark server token and sender for confirmation emails (D-082).
  // Optional in every mode while emails are on hold (D-084).
  mail: { token: string; from: string } | null;
  // Emails the owner about each new paid booking (D-110). Live only.
  alert: { token: string; from: string; to: string } | null;
};

// A sender on the business domain, optionally with a display name.
const sender =
  /^(?:[^<>@\r\n]{1,60} <[\w.%+-]+@[a-z0-9.-]+\.[a-z]{2,}>|[\w.%+-]+@[a-z0-9.-]+\.[a-z]{2,})$/i;
const mailbox = /^[\w.%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i;

// Live settings. Secrets come only from the service's own credential files, never
// from environment variables. There is no signing key or full database key here:
// the payment receiver alone records payments.
function liveSettings(env: NodeJS.ProcessEnv): Settings | null {
  const read = (path: string) => {
    try {
      return readFileSync(path, "utf8").trim();
    } catch {
      return "";
    }
  };
  const secret = (name: string) =>
    env.CREDENTIALS_DIRECTORY
      ? read(env.CREDENTIALS_DIRECTORY + "/" + name)
      : "";
  const project = /^https:\/\/([a-z0-9]{20})\.supabase\.co$/.exec(
    env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "") || "",
  )?.[1];
  // Optional. A missing or wrong value turns alerts off, never booking.
  const alert = {
    token: secret("postmark-token"),
    from: env.GT_MAIL_FROM?.trim() || "",
    to: env.GT_ALERT_TO?.trim() || "",
  };
  const config: Settings = {
    origin: env.GT_BOOKING_ORIGIN || "",
    token: secret("production-token"),
    location: secret("production-location"),
    signing: "",
    cron: secret("booking-cron"),
    actor: env.GT_BOOKING_ACTOR_ID || "",
    square: "https://connect.squareup.com",
    db: "",
    secret: "",
    sandbox: false,
    database: {
      host: "db." + project + ".supabase.co",
      ca: read(env.GT_BOOKING_DB_CA || ""),
      password: secret("booking-db-password"),
    },
    paused:
      !!env.GT_BOOKING_PAUSE_FILE && existsSync(env.GT_BOOKING_PAUSE_FILE),
    employees: null,
    // On hold (D-082). The limited login cannot reach the email queue.
    mail: null,
    alert:
      alert.token && sender.test(alert.from) && mailbox.test(alert.to)
        ? alert
        : null,
  };
  return project &&
    /^https:\/\/[a-z0-9.-]+$/.test(config.origin) &&
    config.token &&
    config.location &&
    config.cron.length >= 24 &&
    uuid.test(config.actor) &&
    config.database!.password.length >= 32 &&
    config.database!.ca.includes("-----BEGIN CERTIFICATE-----")
    ? config
    : null;
}

export function settings(
  env: NodeJS.ProcessEnv = process.env,
): Settings | null {
  const mode = env.GT_BOOKING_MODE;
  if (mode === "production") return liveSettings(env);
  if (mode !== "sandbox") return null;
  const employeeUrl = env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
  const publishable = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const config = {
    origin: env.GT_BOOKING_ORIGIN || "",
    token: env.GT_SQUARE_ACCESS_TOKEN || "",
    location: env.GT_SQUARE_LOCATION_ID || "",
    signing: env.GT_SQUARE_WEBHOOK_KEY || "",
    cron: env.GT_BOOKING_CRON_SECRET || "",
    actor: env.GT_BOOKING_ACTOR_ID || "",
    db: env.GT_BOOKING_SUPABASE_URL || "",
    secret: env.GT_BOOKING_SUPABASE_KEY || "",
    square: "https://connect.squareupsandbox.com",
    sandbox: true,
    database: null,
    paused: false,
    // Missing employee configuration closes interactive access only. Webhooks
    // and cleanup must continue to work for outstanding orders.
    employees:
      employeeUrl &&
      /^https:\/\/[a-z0-9.-]+$/.test(employeeUrl) &&
      publishable?.startsWith("sb_publishable_")
        ? { url: employeeUrl, key: publishable }
        : null,
    mail:
      env.GT_POSTMARK_TOKEN &&
      env.GT_MAIL_FROM &&
      env.GT_POSTMARK_TOKEN === "POSTMARK_API_TEST"
        ? { token: env.GT_POSTMARK_TOKEN, from: env.GT_MAIL_FROM.trim() }
        : null,
    alert: null,
  };
  if (
    !/^https:\/\/[a-z0-9.-]+$/.test(config.origin) ||
    !/^https:\/\/[a-z0-9.-]+$/.test(config.db) ||
    !config.token ||
    !config.location ||
    !config.signing ||
    config.cron.length < 24 ||
    !config.actor ||
    !config.secret ||
    (config.mail && !sender.test(config.mail.from)) ||
    config.db === employeeUrl
  )
    return null;
  return config;
}

const json = (value: unknown, status = 200) =>
  Response.json(value, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
const invalid = () =>
  json({ error: "Check the booking details and try again." }, 400);
const field = (v: unknown, max = 100) =>
  typeof v === "string" && v.trim().length <= max ? v.trim() : "";
const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const day = /^\d{4}-\d\d-\d\d$/;
// The booking proxy overwrites X-Real-IP with the peer address. Never
// accept forwarded chains or a caller-supplied network key in the JSON.
function networkKey(request: Request, secret: string) {
  const ip = request.headers.get("x-real-ip") || "";
  const version = isIP(ip);
  if (!version || ip.includes("%")) return null;
  let network = ip;
  if (version === 6) {
    const canonical = new URL("http://[" + ip + "]").hostname.slice(1, -1);
    const [left, right] = canonical.split("::");
    const head = left ? left.split(":") : [];
    const tail = right ? right.split(":") : [];
    const parts: string[] = [
      ...head,
      ...Array(8 - head.length - tail.length).fill("0"),
      ...tail,
    ];
    // Treat IPv4-mapped addresses as IPv4, and IPv6 privacy addresses as /64.
    network =
      parts.slice(0, 6).join(":") === "0:0:0:0:0:ffff"
        ? parts
            .slice(6)
            .flatMap((word) => {
              const n = parseInt(word, 16);
              return [n >>> 8, n & 255];
            })
            .join(".")
        : parts.slice(0, 4).join(":") + "::/64";
  }
  return createHmac("sha256", secret)
    .update("parking-hold:" + network)
    .digest("hex");
}

const holdErrors = {
  hold_limit:
    "Too many unpaid checkouts are open. Finish or cancel an existing checkout, try again in 15 minutes, or call the office.",
  full: "No spaces are left for these dates. Choose other dates or call the office.",
  duplicate:
    "This phone number or plate already has a checkout in progress or a reservation on these dates. Finish that payment, or call the office to change it.",
  changed:
    "Your details changed after checkout started. Go back to your dates and continue again.",
  expired: "Your 15-minute hold ended. Go back to your dates and start again.",
  price_changed:
    "The price changed. Go back to your dates to see the new total.",
};
const limits = new Map<string, { end: number; count: number }>();
function overLimit(request: Request, operation: string) {
  const now = Date.now();
  const ip = request.headers.get("x-real-ip") || "local";
  const key = operation + ":" + ip;
  if (limits.size > 1000)
    for (const [k, v] of limits) if (v.end <= now) limits.delete(k);
  const bucket = limits.get(key);
  if (!bucket || bucket.end <= now) {
    limits.set(key, { end: now + 60_000, count: 1 });
    return false;
  }
  return ++bucket.count > (operation === "checkout" ? 5 : 60);
}

// Use the exact notification URL and raw body for both test and booking events.
function signedPaymentId(
  request: Request,
  raw: string,
  cfg: Pick<Settings, "origin" | "signing">,
): string | Response {
  if (!cfg.signing || !cfg.origin) return json({}, 503);
  const expected = createHmac("sha256", cfg.signing)
    .update(cfg.origin + "/book/api?webhook" + raw)
    .digest();
  const signature = Buffer.from(
    request.headers.get("x-square-hmacsha256-signature") || "",
    "base64",
  );
  if (
    signature.length !== expected.length ||
    !timingSafeEqual(signature, expected)
  )
    return json({}, 403);
  const event = JSON.parse(raw);
  if (!["payment.created", "payment.updated"].includes(event.type))
    return json({});
  const id = field(event.data?.object?.payment?.id);
  if (!/^[A-Za-z0-9_-]+$/.test(id)) return invalid();
  return id;
}

// Sandbox setup can verify delivery before the isolated checkout database exists.
// This mode never opens checkout, posts a payment, or reads a customer's details.
export async function sandboxNotification(
  request: Request,
  env: NodeJS.ProcessEnv = process.env,
) {
  if (env.GT_BOOKING_MODE !== "sandbox-verify") return json({}, 503);
  if (Number(request.headers.get("content-length")) > 131072)
    return json({}, 413);
  const raw = await request.text();
  if (raw.length > 131072) return json({}, 413);
  try {
    const id = signedPaymentId(request, raw, {
      origin: env.GT_BOOKING_ORIGIN || "",
      signing: env.GT_SQUARE_WEBHOOK_KEY || "",
    });
    if (typeof id !== "string") return id;
    console.info("Square Sandbox payment notification verified");
    return json({ verified: true, sandbox: true });
  } catch {
    return invalid();
  }
}

// Check the same signed-in employee, session lock, idle limit and MFA rules
// as the staff app. Never forward this bearer to the booking DB or Square.
async function activeEmployee(
  request: Request,
  employees: Settings["employees"],
  send: typeof fetch,
) {
  const authorization = request.headers.get("authorization");
  if (
    !employees ||
    !authorization ||
    !/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(authorization)
  )
    return false;
  const check = await send(employees.url + "/rest/v1/rpc/employee_session", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: employees.key,
      Authorization: authorization,
    },
    body: JSON.stringify({ action: "check" }),
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(7000),
  });
  if (!check.ok) return false;
  const session = await check.json();
  return Date.parse(session?.expires) > Date.now();
}

// Seen by the health check. Cleanup proves the timer, this process and the
// database are working. Checkout failures count only when Square itself refuses
// or fails, not when it rejects one customer's details.
const health = { at: Date.now(), failures: 0 };
export function liveHealth(now = Date.now()) {
  const well = now - health.at <= 180_000 && health.failures < 3;
  return json({}, well ? 200 : 503);
}

export async function bookingRequest(
  request: Request,
  cfg: Settings,
  send: typeof fetch = fetch,
  limited: (op: string, p: Payload) => Promise<any> = (op, p) =>
    limitedCall(cfg.database!, op, p),
) {
  const headers = { "Content-Type": "application/json" };
  const db = async (op: string, p: Payload, fn = "online_booking") => {
    if (cfg.database) return await limited(op, p);
    const response = await send(cfg.db + "/rest/v1/rpc/" + fn, {
      method: "POST",
      headers: {
        ...headers,
        apikey: cfg.secret,
        ...(cfg.secret.startsWith("ey")
          ? { Authorization: "Bearer " + cfg.secret }
          : {}),
      },
      body: JSON.stringify({ op, p }),
      cache: "no-store",
      signal: AbortSignal.timeout(7000),
    });
    if (!response.ok) throw Error("Booking unavailable");
    return await response.json();
  };
  const square = async (path: string, method = "GET", body?: Payload) => {
    const response = await send(cfg.square + "/v2/" + path, {
      method,
      headers: {
        ...headers,
        Authorization: "Bearer " + cfg.token,
        "Square-Version": "2026-12-16",
      },
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (method === "DELETE" && response.status === 404) return null;
    if (method === "POST")
      health.failures =
        response.status >= 500 || [401, 403, 429].includes(response.status)
          ? health.failures + 1
          : 0;
    if (!response.ok) throw Error("Checkout unavailable");
    return await response.json();
  };
  // A retry can arrive after a successful DELETE whose response was lost.
  // Square can also drop a link while leaving its order OPEN.
  const cancelLink = async (item: { link: string; order: string }) => {
    if (!item.link || !item.order) return false;
    const result = await square(
      "online-checkout/payment-links/" + encodeURIComponent(item.link),
      "DELETE",
    );
    if (result?.cancelled_order_id)
      return result.cancelled_order_id === item.order;
    // On a second DELETE, Square can return 200 with just the link ID.
    if (result !== null && result.id !== item.link) return false;
    const { order } = await square("orders/" + encodeURIComponent(item.order));
    return (
      order?.id === item.order &&
      order.location_id === cfg.location &&
      order.state === "CANCELED"
    );
  };
  // A paid order can't be cancelled. If its notification never arrived, tell
  // staff once. Only a verified notification can confirm the stay.
  const reportPaidOrder = async (item: { order: string }) => {
    const { order } = await square("orders/" + encodeURIComponent(item.order));
    const tender = order?.tenders?.[0];
    const payment = field(tender?.payment_id ?? tender?.id);
    if (
      order?.id === item.order &&
      order.location_id === cfg.location &&
      order.state !== "CANCELED" &&
      payment
    )
      await db("unreported", { order: item.order, payment });
  };
  // Postmark's invalid-address and inactive-recipient errors are final.
  const postmark = async (token: string, message: Payload) => {
    const response = await send("https://api.postmarkapp.com/email", {
      method: "POST",
      headers: {
        ...headers,
        Accept: "application/json",
        "X-Postmark-Server-Token": token,
      },
      body: JSON.stringify({
        ...message,
        MessageStream: "outbound",
        TrackOpens: false,
        TrackLinks: "None",
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    const result = await response.json().catch(() => ({}));
    return response.ok && result.ErrorCode === 0
      ? { id: result.MessageID }
      : {
          error: "Postmark " + response.status + " " + (result.ErrorCode ?? ""),
          final: [300, 406].includes(result.ErrorCode),
        };
  };
  // Each claimed message gets one attempt per run. A failure leaves it queued
  // for a later run. Final errors go straight to a shift note.
  const sendConfirmations = async (mail: NonNullable<Settings["mail"]>) => {
    let sent = 0;
    const due: QueuedEmail[] = await db("due", {}, "booking_email");
    for (const m of due) {
      const { subject, text, html } = confirmationEmail(m);
      try {
        const { error, final, id } = await postmark(mail.token, {
          From: mail.from,
          To: m.recipient,
          ReplyTo: office.email,
          Subject: subject,
          TextBody: text,
          HtmlBody: html,
          Tag: "booking-confirmation",
        });
        if (error)
          await db("failed", { id: m.id, error, final }, "booking_email");
        else {
          await db("sent", { id: m.id, message: id }, "booking_email");
          sent++;
        }
      } catch {
        /* Timed out or unreachable. The lease expires and a later run retries. */
      }
    }
    return sent;
  };
  // Tells the owner about new paid bookings, on the same terms. The few claimed
  // alerts go together, so a slow email service can't hold up cleanup for long.
  const sendAlerts = async (alert: NonNullable<Settings["alert"]>) => {
    // Codes only. The log must not name the owner or a customer.
    const log = (reason: string) =>
      console.error("Booking alert failed", reason);
    const code = (e: unknown) =>
      (e as { code?: string }).code ?? (e as Error).name;
    let sent = 0;
    try {
      const due: BookingAlert[] = await db("alert_due", {});
      await Promise.all(
        due.map(async (a) => {
          const { rental } = a;
          const { subject, text } = alertEmail(a);
          try {
            const { error, final } = await postmark(alert.token, {
              From: alert.from,
              To: alert.to,
              Subject: subject,
              TextBody: text,
              Tag: "booking-alert",
            });
            if (error) {
              log(error);
              await db("alert_failed", { rental, error, final });
            } else {
              await db("alert_sent", { rental });
              sent++;
            }
          } catch (e) {
            log(code(e));
          }
        }),
      );
    } catch (e) {
      log(code(e));
    }
    return sent;
  };
  try {
    const path = new URL(request.url);
    if (path.searchParams.has("cleanup")) {
      if (request.headers.get("authorization") !== "Bearer " + cfg.cron)
        return json({}, 403);
      const expired = await db("expired", {});
      let removed = 0;
      for (const item of expired) {
        try {
          if (await cancelLink(item)) {
            await db("expire", { order: item.order });
            removed++;
            continue;
          }
        } catch {
          /* A payment may have completed. Check the order below. */
        }
        try {
          await reportPaidOrder(item);
        } catch {
          /* Square or the ledger is unreachable. A later run checks again. */
        }
      }
      await db("expire", {});
      const emailed = cfg.mail ? await sendConfirmations(cfg.mail) : 0;
      // An email problem is not a booking outage, so it can't delay this.
      health.at = Date.now();
      const alerted = cfg.alert ? await sendAlerts(cfg.alert) : 0;
      return json({
        removed,
        remaining: expired.length - removed,
        emailed,
        alerted,
      });
    }
    const hook = path.searchParams.has("webhook");
    // Live notices belong to the payment receiver. Refuse, so Square retries.
    if (hook && !cfg.sandbox) return json({}, 503);
    if (Number(request.headers.get("content-length")) > (hook ? 131072 : 4096))
      return json({}, 413);
    const raw = await request.text();
    if (raw.length > (hook ? 131072 : 4096)) return json({}, 413);
    if (hook) {
      const id = signedPaymentId(request, raw, cfg);
      if (typeof id !== "string") return id;
      const { payment } = await square("payments/" + encodeURIComponent(id));
      if (
        payment?.id !== id ||
        payment.status !== "COMPLETED" ||
        payment.location_id !== cfg.location ||
        !payment.order_id
      )
        return json({});
      // A fully refunded Square payment can still be COMPLETED. Use a separate
      // operation so a server running an older database fails closed.
      const refunded = payment.refunded_money?.amount ?? 0;
      const refundSeen = refunded !== 0 || payment.refund_ids?.length > 0;
      const result = await db(refundSeen ? "refunded" : "paid", {
        order: payment.order_id,
        payment: id,
        ...(refundSeen ? { refunded_cents: refunded } : {}),
        currency: payment.total_money?.currency,
        cents: payment.total_money?.amount,
        ...(Number.isFinite(Date.parse(payment.created_at))
          ? { paid_at: payment.created_at }
          : {}),
      });
      // Only our tagged checkouts should retry a notification that raced
      // the order attachment. Other Square sales belong outside this ledger.
      if (result.state === "unrelated" && payment.note === bookingNote)
        return json({}, 503);
      return json({ ok: true });
    }
    if (
      request.headers.get("origin") !== cfg.origin ||
      !request.headers.get("content-type")?.startsWith("application/json")
    )
      return json({}, 403);
    const q = JSON.parse(raw);
    if (!["availability", "checkout", "status", "cancel"].includes(q.op))
      return invalid();
    if (overLimit(request, q.op))
      return json({ error: "Please wait a minute before trying again." }, 429);
    if (cfg.sandbox && !(await activeEmployee(request, cfg.employees, send)))
      return json({ error: "Sign in again to use the private Sandbox." }, 403);
    if (cfg.paused && ["availability", "checkout"].includes(q.op))
      return json(
        {
          error: "Online booking is paused. Please call the office to reserve.",
        },
        503,
      );
    if (
      q.op !== "availability" &&
      (typeof q.token !== "string" || !uuid.test(q.token))
    )
      return invalid();
    if (q.op === "status") return json(await db("status", { token: q.token }));
    // Release an unpaid hold when the customer goes back or starts over.
    // Square must cancel the link's order first, so it can no longer be paid.
    if (q.op === "cancel") {
      const h = await db("link", { token: q.token });
      if (h.state !== "pending") return json({ state: h.state });
      if (h.link) {
        if (!(await cancelLink(h)))
          return json(
            {
              error:
                "We couldn’t release your space. If you paid, call the office before trying again.",
            },
            409,
          );
      }
      const { released } = await db("release", {
        token: q.token,
        order: h.order ?? "",
      });
      return json({ state: released ? "released" : "unknown" });
    }
    if (
      typeof q.arrival !== "string" ||
      typeof q.departure !== "string" ||
      !day.test(q.arrival) ||
      !day.test(q.departure) ||
      !["daily", "monthly"].includes(q.plan)
    )
      return invalid();
    const rates = taxedRates(
      formatInTimeZone(new Date(), "America/New_York", "yyyy-MM-dd"),
    );
    const dates = {
      arrival: q.arrival,
      departure: q.departure,
      plan: q.plan,
      rates,
    };
    if (q.op === "availability") return json(await db("availability", dates));
    const guest = {
      name: field(q.name),
      phone: field(q.phone, 30).replace(/\D/g, ""),
      email: field(q.email, 180),
      vehicle: field(q.vehicle, 50),
      plate: field(q.plate, 24).toUpperCase(),
    };
    if (
      !Number.isSafeInteger(q.cents) ||
      !guest.name ||
      !guest.plate ||
      !vehicleTypes.includes(guest.vehicle) ||
      !/^\d{10,15}$/.test(guest.phone) ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(guest.email) ||
      q.website ||
      q.accepted !== true
    )
      return invalid();
    const network = networkKey(request, cfg.cron);
    if (!network)
      return json(
        { error: "Checkout unavailable. Please call the office." },
        503,
      );
    const hold = await db("limited_hold", {
      network,
      ...dates,
      actor: cfg.actor,
      token: q.token,
      cents: q.cents,
      guest,
    });
    if (
      hold.state ||
      !Number.isSafeInteger(hold.cents) ||
      hold.cents !== q.cents
    )
      return json(
        {
          state: hold.state,
          error:
            holdErrors[hold.state as keyof typeof holdErrors] ??
            "Check your dates and price or call the office before paying.",
        },
        hold.state === "hold_limit" ? 429 : 409,
      );
    // Florida wants the tax stated on the receipt. Square shows this name there.
    const gross = rates[q.plan as Plan];
    const tax = hold.cents - (hold.cents / gross) * onlineRates[q.plan as Plan];
    const { payment_link: link } = await square(
      "online-checkout/payment-links",
      "POST",
      {
        idempotency_key: q.token,
        payment_note: bookingNote,
        quick_pay: {
          name:
            "GT Parking · " +
            q.plan +
            " · " +
            q.arrival +
            " to " +
            q.departure +
            " · includes $" +
            (tax / 100).toFixed(2) +
            " Florida sales tax",
          price_money: { amount: hold.cents, currency: "USD" },
          location_id: cfg.location,
        },
        checkout_options: {
          redirect_url:
            cfg.origin +
            (cfg.sandbox ? "/book/sandbox?return=1" : "/book?return=1"),
          allow_tipping: false,
          accepted_payment_methods: { apple_pay: true, bank_account: false },
        },
        // Keep fictional guest emails out of Square Sandbox, which rejects example.com.
        ...(cfg.sandbox
          ? {}
          : { pre_populated_data: { buyer_email: guest.email } }),
      },
    );
    if (
      !link?.order_id ||
      !link.id ||
      typeof link.url !== "string" ||
      !link.url.startsWith(
        cfg.sandbox ? "https://sandbox.square.link/" : "https://square.link/",
      )
    )
      throw Error("Invalid checkout");
    await db("attach", { token: q.token, order: link.order_id, link: link.id });
    return json({ url: link.url, expires: hold.expires });
  } catch (error) {
    // The database or network code only. Messages could name a customer.
    if (cfg.database)
      console.error(
        "Booking request failed",
        (error as { code?: string }).code ?? (error as Error).name,
      );
    return json(
      {
        error:
          "Unable to verify your booking. If you paid, call the office before trying again.",
      },
      503,
    );
  }
}
