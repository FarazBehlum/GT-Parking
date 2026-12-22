import { createHmac, timingSafeEqual } from "node:crypto";

import { onlineRates, vehicleTypes } from "../options";
type Payload = Record<string, unknown>;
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
};

export function settings(
  env: NodeJS.ProcessEnv = process.env,
): Settings | null {
  const mode = env.GT_BOOKING_MODE;
  if (mode !== "sandbox" && mode !== "production") return null;
  const config = {
    origin: env.GT_BOOKING_ORIGIN || "",
    token: env.GT_SQUARE_ACCESS_TOKEN || "",
    location: env.GT_SQUARE_LOCATION_ID || "",
    signing: env.GT_SQUARE_WEBHOOK_KEY || "",
    cron: env.GT_BOOKING_CRON_SECRET || "",
    actor: env.GT_BOOKING_ACTOR_ID || "",
    db: env.GT_BOOKING_SUPABASE_URL || "",
    secret: env.GT_BOOKING_SUPABASE_KEY || "",
    square:
      mode === "sandbox"
        ? "https://connect.squareupsandbox.com"
        : "https://connect.squareup.com",
    sandbox: mode === "sandbox",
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
    (mode === "sandbox" &&
      config.db === env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "")) ||
    (mode === "production" &&
      config.db !== env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, ""))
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

export async function bookingRequest(
  request: Request,
  cfg: Settings,
  send: typeof fetch = fetch,
) {
  const headers = { "Content-Type": "application/json" };
  const db = async (op: string, p: Payload) => {
    const response = await send(cfg.db + "/rest/v1/rpc/online_booking", {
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
    if (!response.ok) throw Error("Checkout unavailable");
    return await response.json();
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
          const response = await square(
            "online-checkout/payment-links/" + encodeURIComponent(item.link),
            "DELETE",
          );
          if (response.cancelled_order_id === item.order) {
            await db("expire", { order: item.order });
            removed++;
          }
        } catch {
          /* A payment may have completed. Leave the order for reconciliation. */
        }
      }
      await db("expire", {});
      return json({ removed, remaining: expired.length - removed });
    }
    const hook = path.searchParams.has("webhook");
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
      await db("paid", {
        order: payment.order_id,
        payment: id,
        currency: payment.total_money?.currency,
        cents: payment.total_money?.amount,
      });
      return json({ ok: true });
    }
    if (
      request.headers.get("origin") !== cfg.origin ||
      !request.headers.get("content-type")?.startsWith("application/json")
    )
      return json({}, 403);
    const q = JSON.parse(raw);
    if (!["availability", "checkout", "status"].includes(q.op))
      return invalid();
    if (overLimit(request, q.op))
      return json({ error: "Please wait a minute before trying again." }, 429);
    if (
      q.op !== "availability" &&
      (typeof q.token !== "string" || !uuid.test(q.token))
    )
      return invalid();
    if (q.op === "status") return json(await db("status", { token: q.token }));
    if (
      typeof q.arrival !== "string" ||
      typeof q.departure !== "string" ||
      !day.test(q.arrival) ||
      !day.test(q.departure) ||
      !["daily", "weekly", "monthly"].includes(q.plan)
    )
      return invalid();
    const dates = {
      arrival: q.arrival,
      departure: q.departure,
      plan: q.plan,
      rates: onlineRates,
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
    const hold = await db("hold", {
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
          error:
            hold.state === "full"
              ? "No spaces left for these dates."
              : "Check your dates and price or call the office before paying.",
        },
        409,
      );
    const { payment_link: link } = await square(
      "online-checkout/payment-links",
      "POST",
      {
        idempotency_key: q.token,
        quick_pay: {
          name:
            "GT Parking · " + q.plan + " · " + q.arrival + " to " + q.departure,
          price_money: { amount: hold.cents, currency: "USD" },
          location_id: cfg.location,
        },
        checkout_options: {
          redirect_url: cfg.origin + "/book?return=1",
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
  } catch {
    return json(
      {
        error:
          "Unable to verify your booking. If you paid, call the office before trying again.",
      },
      503,
    );
  }
}
