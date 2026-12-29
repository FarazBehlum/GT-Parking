import { useEffect, useState } from "react";
import { formatInTimeZone } from "date-fns-tz";
import {
  call,
  calendarDate,
  confirmationNumber,
  day,
  money,
  zone,
  type Data,
  type Rental,
} from "./model";

type Snapshot = Record<string, string | number | boolean | null>;
type Entry = {
  id: number;
  action: string;
  at: string;
  actor: string;
  before?: Snapshot;
  after?: Snapshot;
  payment?: {
    month?: number;
    id: number;
    original: number;
    advance?: boolean;
    method: string;
    amount: number;
  };
  reason?: string;
  legacy: boolean;
  discount?: { month: number; amount: number };
  charge?: { month: number; amount: number; description: string };
};
export const actions: Record<string, string> = {
  charge: "Extra charge added",
  removeCharge: "Extra charge removed",
  discount: "Discount applied",
  reverseDiscount: "Discount reversed",
  reserve: "Reservation created",
  walk: "Walk-in checked in",
  move: "Space changed",
  checkin: "Checked in",
  undoCheckin: "Check-in undone",
  checkout: "Checked out",
  cancel: "Reservation cancelled",
  endLease: "Lease ended early",
  renew: "Month renewed",
  noShow: "Marked no-show",
  wait: "Waiting request added",
  closeWait: "Waiting request removed",
  handover: "Shift note added",
  completeNote: "Shift note completed",
  customer: "Customer added",
  vehicle: "Vehicle added",
  contact: "Contact added",
  block: "Space blocked",
  unblock: "Space reopened",
  employee: "Employee access updated",
  layout: "Map updated",
  expense: "Expense recorded",
  extend: "Stay extended",
  reschedule: "Dates edited",
  details: "Reservation edited",
  price: "Price set",
  payment: "Payment recorded",
  correction: "Payment corrected",
  refund: "Refund recorded",
  combinedInvoice: "Combined invoice saved",
  combinedPayment: "Combined payment recorded",
  mergeCustomers: "Customer profiles merged",
  transferStays: "Stays transferred to company",
  addToCompany: "Company contact added",
  editProfile: "Customer profile corrected",
  editVehicle: "Vehicle profile corrected",
  authorize: "Driver authorized",
  revokeDriver: "Driver authorization revoked",
  emailDocument: "Document emailed",
  shareLink: "Document link created",
  revokeLink: "Document link turned off",
};
const fields: Record<string, string> = {
  lease_type: "Lease type",
  state: "Status",
  space: "Space",
  customer: "Customer",
  vehicle: "Vehicle",
  driver: "Driver",
  authorized: "Authorized",
  billing_address: "Billing address",
  arrival: "Arrival",
  departure: "Departure",
  checked_in: "Check-in",
  checked_out: "Checkout",
  rate_plan: "Rate plan",
  daily_rate: "Daily rate",
  billed_days: "Billable days",
  price: "Agreed total",
  terms: "Payment terms",
  notes: "Notes",
  name: "Name",
  booking_name: "Reservation name",
  company_name: "Company name",
  phone: "Phone",
  email: "Email",
  company: "Company",
  plate: "Truck plate",
  trailer: "Trailer plate",
  unit: "Unit",
};
const timestamp = (s: string) =>
  formatInTimeZone(s, zone, "MMM d, yyyy · h:mm:ss a zzz");
function display(row: Snapshot | undefined, key: string, d: Data) {
  if (key === "departure" && row?.departure_date)
    return calendarDate(String(row.departure_date));
  if (key === "state" && row?.no_show) return "No-show";
  const value = row?.[key];
  if (value == null || value === "") return "";
  const text = String(value);
  switch (key) {
    case "customer":
      return (
        (d.customers.find((c) => c.id === value)?.name || "Customer") +
        " (#" +
        value +
        ")"
      );
    case "driver":
      return d.contacts.find((c) => c.id === value)?.name || text;
    case "authorized":
      return value ? "Yes" : "No";
    case "vehicle": {
      const v = d.vehicles.find((v) => v.id === value);
      return (
        (v?.plate || v?.unit || v?.trailer || "Vehicle") + " (#" + value + ")"
      );
    }
    case "space":
      return "#" + value;
    case "price":
    case "daily_rate":
      return money(Number(value));
    case "arrival":
      return calendarDate(day(text));
    case "departure":
    case "checked_in":
    case "checked_out":
      return timestamp(text);
    case "company":
      return value ? "Yes" : "No";
    case "terms":
      return value === "advance" ? "Advance" : "At departure";
    case "rate_plan":
      return value === "standard"
        ? "Daily"
        : value === "credit"
          ? "Credit card"
          : text;
    default:
      return text;
  }
}
function Differences({ entry, d }: { entry: Entry; d: Data }) {
  const { before, after, payment } = entry;
  if (payment)
    return (
      <p>
        {payment.month && payment.month > 1
          ? "Month " + payment.month + " · "
          : ""}
        {payment.advance && "Parking advance · "}
        {payment.method} · <strong>{money(payment.amount)}</strong> · Receipt #
        {payment.id}
        {payment.original ? " against #" + payment.original : ""}
      </p>
    );
  const rows = Object.entries(fields).flatMap(([key, label]) => {
    const prev = display(before, key, d),
      next = display(after, key, d);
    if (prev === next) return [];
    return [
      <div key={key}>
        <dt>{label}</dt>
        <dd>
          {before && (
            <>
              <span>{prev || "Not set"}</span> →{" "}
            </>
          )}
          {next || "Not set"}
        </dd>
      </div>,
    ];
  });
  return rows.length ? <dl>{rows}</dl> : <p>No field differences recorded.</p>;
}
export function ChangeLog({
  d,
  stay,
  customer,
  back,
}: {
  d: Data;
  stay?: Rental;
  customer?: number;
  back: () => void;
}) {
  const [entries, setEntries] = useState<Entry[]>();
  const [error, fail] = useState("");
  const [refresh, retry] = useState(0);
  useEffect(() => {
    let live = true;
    fail("");
    const request = stay
      ? call("history", { rental: stay.id })
      : call("customerHistory", { customer: customer! });
    request
      .then((data) => {
        if (live) setEntries(data);
      })
      .catch(() => {
        if (live) fail("Could not load the change log. Try refreshing.");
      });
    return () => {
      live = false;
    };
  }, [stay?.id, customer, refresh, d]);
  return (
    <div className="stayLog">
      <strong>
        {stay ? (
          <>
            {confirmationNumber(stay.id)} · Space {stay.space}
          </>
        ) : (
          d.customers.find((c) => c.id === customer)?.name
        )}
      </strong>
      <div>
        <button onClick={back}>
          {stay ? "Back to stay" : "Back to customer"}
        </button>
        <button onClick={() => retry((n) => n + 1)}>Refresh history</button>
      </div>
      {error ? (
        <p role="alert">{error}</p>
      ) : !entries ? (
        <p role="status">Loading history…</p>
      ) : !entries.length ? (
        <p>No changes recorded.</p>
      ) : (
        <>
          <small>
            {entries.some((e) => e.legacy) &&
              "Historical entries use available records and current employee names. "}
            {stay
              ? "Customer and vehicle IDs use current profile labels."
              : "Profile changes appear here and on stays linked at the time of the edit."}
          </small>
          <ol>
            {entries.map((e) => (
              <li key={e.id}>
                <h3>
                  {e.action === "cancel" && e.before?.state === "closed"
                    ? "Closed stay cancelled"
                    : actions[e.action] || e.action}
                </h3>
                <p>
                  <strong>{e.actor}</strong>
                  <br />
                  <time dateTime={e.at}>{timestamp(e.at)}</time>
                  {e.legacy ? " · Historical" : ""}
                </p>
                {e.charge ? (
                  <p>
                    Invoice {e.charge.month} ·{" "}
                    {money(Math.abs(e.charge.amount))}
                    <br />
                    <b>For</b> · {e.charge.description}
                  </p>
                ) : e.discount ? (
                  <p>
                    Invoice {e.discount.month} ·{" "}
                    {money(Math.abs(e.discount.amount))}
                  </p>
                ) : (
                  <Differences entry={e} d={d} />
                )}
                {e.reason && e.action !== "charge" && (
                  <p>
                    <b>Reason</b> · {e.reason}
                  </p>
                )}
              </li>
            ))}
          </ol>
        </>
      )}
    </div>
  );
}
