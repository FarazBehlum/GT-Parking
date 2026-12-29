import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { createClient } from "@supabase/supabase-js";
export const demo =
  process.env.NODE_ENV === "development" &&
  process.env.NEXT_PUBLIC_DEMO === "true";
export const localTrial =
  demo && process.env.NEXT_PUBLIC_LOCAL_TRIAL === "true";
const trialStorageKey = "gt-parking-trial-session";
let sessionKey = "";
export function savedTrialKey() {
  try {
    return sessionStorage.getItem(trialStorageKey) || "";
  } catch {
    return "";
  }
}
export function trialKey(key: string) {
  sessionKey = key;
  try {
    if (key) sessionStorage.setItem(trialStorageKey, key);
    else sessionStorage.removeItem(trialStorageKey);
  } catch {
    // The current page can still use the in-memory session.
  }
}
export function lockTrial() {
  const pending = call("localLogout").catch(() => {});
  trialKey("");
  window.dispatchEvent(new Event("trialLocked"));
  return pending;
}
function browserSessionStorage() {
  try {
    return window.sessionStorage;
  } catch {
    return undefined;
  }
}
const url = process.env.NEXT_PUBLIC_SUPABASE_URL,
  key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const hostedStorage =
  typeof window === "undefined" ? undefined : browserSessionStorage();
export const client =
  !demo && url && key
    ? createClient(url, key, {
        auth: {
          persistSession: !!hostedStorage,
          detectSessionInUrl: false,
          storage: hostedStorage,
        },
      })
    : null;
export type Input = Record<string, string | number>;
// The server could not be reached or could not answer. Unlike a refusal, this
// says nothing about the employee's access, so the screen stays open.
export class ConnectionError extends Error {
  constructor(
    message = "Can’t reach GT Parking. If you were saving, check that it was recorded before trying again.",
  ) {
    super(message);
    this.name = "ConnectionError";
  }
}
// Supabase reports a request that got no reply as status 0.
export const unreachable = (status?: number) =>
  status === 0 || status === 429 || (status ?? 200) >= 500;
async function callDemo(op: string, p: Input, sent: string) {
  const response = await fetch("/api/demo", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(localTrial ? { "X-Employee": sent } : {}),
    },
    body: JSON.stringify({ op, p }),
  }).catch(() => undefined);
  if (!response || unreachable(response.status)) throw new ConnectionError();
  return { ...(await response.json()), status: response.status };
}
export async function call(op: string, p: Input = {}) {
  const sent = sessionKey;
  const { data, error, status } = demo
    ? await callDemo(op, p, sent)
    : op === "customerHistory"
      ? await client!.rpc("customer_history", { customer_id: p.customer })
      : op === "sharedDocument"
        ? await client!.rpc("shared_document", { token: p.token })
        : await client!.rpc(
            op === "teamActivity"
              ? "team_activity"
              : op === "performance"
                ? "lot_performance"
                : op.startsWith("report")
                  ? "lot_reports"
                  : op.startsWith("inspection")
                    ? "inspect_lot"
                    : "parking",
            { op, p },
          );
  if (localTrial && sent && (sent !== sessionKey || error)) {
    if (sent !== sessionKey) throw Error("Session ended.");
    if (
      error === "Trial locked. Sign in again." ||
      String(error).includes("Windows desktop")
    ) {
      trialKey("");
      window.dispatchEvent(new Event("trialLocked"));
    }
  }
  if (error && unreachable(status))
    throw new ConnectionError(
      op === "sharedDocument"
        ? "Can’t load this right now. Check your internet connection and try again."
        : undefined,
    );
  if (error) throw Error(error.message || error);
  return data;
}
export type Space = {
  id: number;
  x: number;
  y: number;
  angle: number;
  blocked: string;
  repair?: number;
};
export type Month = { start: string; end: string; due: string; amount: number };
// An extra service on a stay's invoice. Removing one adds a negative entry
// that points to the original; customer links receive active charges only.
export type Charge = {
  id: number;
  cardReceipt?: number;
  month: number;
  amount: number;
  original?: number | null;
  description: string;
  reason?: string | null;
  actor?: string;
  employee?: string;
  created: string;
};
export type Discount = {
  id: number;
  month: number;
  amount: number;
  original: number | null;
  reason: string;
  actor: string;
  employee: string;
  created: string;
};
export type Rental = {
  discounts?: Discount[];
  charges?: Charge[];
  booking_name?: string;
  company_name?: string;
  lease_type?: "term";
  monthly_start?: string;
  months?: Month[];
  no_show?: boolean;
  // Set only when a reservation was cancelled, not for no-shows or undone walk-ins.
  cancelled_at?: string | null;
  driver?: number;
  group_id?: number;
  revision: string;
  id: number;
  customer: number;
  vehicle: number;
  space: number;
  arrival: string;
  departure: string;
  departure_date?: string;
  checked_in: string;
  checked_out: string;
  state: string;
  price: number;
  rate_plan?: "standard" | "credit" | "monthly";
  daily_rate?: number;
  billed_days?: number;
  extra_days?: number;
  undo_checkin?: {
    from: "reservation" | "walk";
    entered: string;
    arrival?: string;
    blocked?: string;
  } | null;
  rate_start?: string;
  terms: string;
  notes: string;
};
export type Person = {
  billing_address?: string;
  revision?: string;
  id: number;
  name: string;
  phone: string;
  company: boolean;
  email: string;
  notes: string;
};
export type Payment = {
  is_advance?: boolean;
  billing_month?: number;
  id: number;
  rental: number;
  amount: number;
  created: string;
  employee: string;
  method: string;
  note: string;
  kind: string;
  original: number;
};
export type DeskItem = {
  id: number;
  kind: "wait" | "handover";
  employee: string;
  created: string;
  name: string;
  phone: string;
  plate: string;
  arrival: string;
  departure: string;
  note: string;
};
export type Data = {
  localTeam?: Record<string, string>;
  reportScope?: { stays: number[]; expenses: number[]; version: number };
  timeline?: {
    at: string;
    action: "move" | "block" | "unblock";
    rental: number | null;
    space: number | string | null;
  }[];
  desk: DeskItem[];
  activity: {
    id: number;
    action: string;
    actor: string;
    created: string;
    rental: number | null;
    space: string | null;
    record: number | null;
  }[];
  me: string;
  employees: { id: string; name: string; role: string; version: number }[];
  spaces: Space[];
  customers: Person[];
  vehicles: {
    revision: string;
    id: number;
    customer: number;
    plate: string;
    trailer: string;
    unit: string;
    notes: string;
  }[];
  contacts: (Person & {
    customer: number;
    person_id?: number;
    authorized: boolean;
  })[];
  rentals: Rental[];
  payments: Payment[];
  closes?: {
    id: number;
    business_day: string;
    employee: string;
    created: string;
    last_receipt: number;
    expected: Record<string, number>;
    counted: Record<string, number>;
    explanation: string | null;
  }[];
  expenses: {
    id: number;
    day: string;
    category: string;
    amount: number;
    employee: string;
    description: string;
    attached: boolean;
  }[];
};
export const dailyRate = 30;
// Customers pay the other company, which pays the lot later. Daily close skips
// these receipts because there is no money to count that day.
export const siteMethod = "Third-party site";
export const countedMethods = ["Cash", "Zelle", "Wire transfer", "Square"];
export const paymentMethods = [...countedMethods, siteMethod];
// Whole cents, so a rate such as $45.55 totals exactly what the database expects.
export const dailyTotal = (days: number, rate: number) =>
  (days * Math.round(rate * 100)) / 100;
export const zone = "America/New_York";
export const day = (d: string | Date) =>
  formatInTimeZone(d, zone, "yyyy-MM-dd");
export const time = (d: string) =>
  d ? formatInTimeZone(d, zone, "MMM d, yyyy · h:mm a") : "Open-ended";
export type BookingWindow = { arrival: string | null; departure: string };
export const stamp = (s: string) => fromZonedTime(s, zone).toISOString();
export const calendarDate = (date: string) =>
  date
    ? formatInTimeZone(stamp(date + "T12:00"), zone, "MMM d, yyyy")
    : "Open-ended";
export const outDate = (r: Rental) =>
  r.departure_date || (r.departure ? day(r.departure) : "");
export function endOfStay(date: string) {
  const next = new Date(date + "T00:00:00Z");
  next.setUTCDate(next.getUTCDate() + 1);
  return Date.parse(stamp(next.toISOString().slice(0, 10) + "T00:00"));
}
export const calendarDays = (start: string, end: string) =>
  start && end && end >= start
    ? Math.max(1, (Date.parse(end) - Date.parse(start)) / 86400000)
    : 0;
export const money = (n: number) =>
  n.toLocaleString("en-US", { style: "currency", currency: "USD" });
export const sum = (rows: { amount: number }[]) =>
  rows.reduce((s, r) => s + Math.round(r.amount * 100), 0) / 100;
export const labels = [
  "Available",
  "Reserved",
  "Paid",
  "Due at exit",
  "Outstanding",
  "Blocked",
  "Leased",
];
export const discountTotal = (r: Rental, index?: number) =>
  sum(
    (r.discounts || []).filter(
      (x) => index === undefined || x.month === index + 1,
    ),
  );
export const cardFeeTotal = (r: Rental) =>
  sum((r.charges || []).filter((x) => x.cardReceipt != null));
// Net extra charges, for one invoice period or the whole stay.
export const chargeTotal = (r: Rental, index?: number) =>
  sum(
    (r.charges || []).filter(
      (x) => index === undefined || x.month === index + 1,
    ),
  );
// Charges still on the invoice: added and not removed.
export const activeCharges = (r: Rental, index?: number) =>
  (r.charges || []).filter(
    (x) =>
      x.amount > 0 &&
      !x.original &&
      !r.charges!.some((y) => y.original === x.id) &&
      (index === undefined || x.month === index + 1),
  );
export function ledger(d: Data) {
  const paid = (r: Rental) => sum(d.payments.filter((p) => p.rental === r.id));
  const balance = (r: Rental) =>
    r.state === "cancelled" || r.price == null
      ? 0
      : Math.round(
          (r.price + chargeTotal(r) - discountTotal(r) - paid(r)) * 100,
        ) / 100;
  const customer = (id: number) => d.customers.find((c) => c.id === id)!;
  const vehicle = (id: number) => d.vehicles.find((v) => v.id === id);
  const live = d.rentals.filter((r) =>
    ["active", "reserved"].includes(r.state),
  );
  const active = live.filter((r) => r.state === "active");
  const late = (r: Rental) => Date.parse(r.departure) <= Date.now();
  function status(s: Space) {
    const r = active.find((r) => r.space === s.id);
    if (s.blocked) return 5;
    if (
      !r &&
      live.some(
        (a) =>
          a.space === s.id &&
          a.lease_type &&
          Date.parse(a.arrival) <= Date.now() &&
          Date.parse(a.departure) > Date.now(),
      )
    )
      return 6;
    if (!r) return live.some((r) => r.space === s.id) ? 1 : 0;
    return r.price == null
      ? 3
      : !balance(r)
        ? 2
        : r.terms === "departure" && !late(r)
          ? 3
          : 4;
  }
  const fits = (
    id: number,
    start: number,
    end: number,
    current?: number,
    now = false,
  ) =>
    !d.spaces[id - 1]?.blocked &&
    !live.some(
      (r) =>
        r.id !== current &&
        r.space === id &&
        ((r.state === "active" && (now || late(r))) ||
          (Date.parse(r.arrival) < end &&
            (!r.departure || Date.parse(r.departure) > start))),
    );
  return { paid, balance, customer, vehicle, live, active, late, status, fits };
}
// Match the reference on previously issued confirmations, including after date changes.
export const confirmationNumber = (id: number) =>
  "CNF-" + String(id).padStart(6, "0");

export function confirmationLookup(query: string, stays: Rental[]) {
  const value = query.trim().replace(/^#\s*/, "");
  const prefixed = /^cnf[\s-]*(\d+)$/i.exec(value);
  if (!prefixed && !/^\d{6,}$/.test(value)) return;
  const id = Number(prefixed?.[1] ?? value);
  const match = stays.find((r) => r.id === id);
  // Unmatched numbers can still be plates or phone numbers.
  return match ? [match] : prefixed ? [] : undefined;
}

// Anchor every calculation to the original calendar day, even after a short month.
export function anniversary(start: string, n: number, offset = 0) {
  const [year, month, date] = start.split("-").map(Number);
  const target = month - 1 + n;
  const last = new Date(Date.UTC(year, target + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, target, Math.min(date, last) + offset))
    .toISOString()
    .slice(0, 10);
}
export const contractStart = (r: Rental) =>
  r.monthly_start || day(r.checked_in || r.arrival);
export function billingPeriods(r: Rental): Month[] {
  if (r.months?.length) return r.months;
  const start = contractStart(r),
    end = outDate(r);
  return [
    { start, end, amount: r.price, due: r.terms === "advance" ? start : end },
  ];
}
export const installmentBalance = (d: Data, r: Rental, index: number) =>
  Math.round(
    (billingPeriods(r)[index].amount +
      chargeTotal(r, index) -
      discountTotal(r, index) -
      sum(
        d.payments.filter(
          (p) => p.rental === r.id && (p.billing_month || 1) === index + 1,
        ),
      )) *
      100,
  ) / 100;
export function invoiceNumber(id: number, index: number) {
  return (
    "INV-" +
    String(id).padStart(6, "0") +
    (index ? "-" + String(index + 1).padStart(2, "0") : "")
  );
}

export function bookingNames(person: Person, r: Rental) {
  const name = r.booking_name || (person.company ? "" : person.name);
  const company = person.company ? person.name : r.company_name || "";
  return {
    name,
    company,
    label: [name, company].filter(Boolean).join(" · ") || person.name,
  };
}
