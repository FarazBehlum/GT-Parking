"use client";
import { CombinedInvoice } from "./combined-invoice";
import { CustomerTools } from "./customer-tools";
import { TrialGate } from "./trial-gate";
import {
  deskLists,
  deskStatus,
  shiftDay,
  stayWindow,
  type DeskList,
} from "./desk-lists";
import {
  chargeTotal,
  cardFeeTotal,
  dailyRate,
  dailyTotal,
  discountTotal,
  localTrial,
  lockTrial,
  paymentMethods,
} from "./model";
import { BackdatedCheckout } from "./backdate";
import { AdjustFields, ReceiptSummary, canAdjust } from "./adjust";
import { PriorWalk } from "./prior-walk";
import { PaymentsDesk, ExtraDays, DiscountPanel, ChargePanel } from "./folio";
import {
  Contracts,
  ContractSummary,
  contract,
  Renewal,
  InvoicePayment,
} from "./contracts";
import { DeskTools, DuplicateWarning } from "./desk";
import type { DeskItem } from "./model";
import {
  Directory,
  AccountSummary,
  AccountStays,
  DriverPicker,
  DriverList,
} from "./accounts";
import { GroupBooking } from "./group";
import { useEffect, useRef, useState, useMemo, FormEvent } from "react";
import {
  keepsDraft,
  refill,
  resumeFrom,
  saveWorkspace,
  signOut,
  snapshot,
  type Field,
} from "./resume";
import { financialData, ReportScope } from "./report-scope";
import {
  Truck,
  CalendarSearch,
  ChevronRight,
  ChevronLeft,
  Search,
  X,
  RefreshCw,
} from "lucide-react";
import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { ConnectionNotice } from "./connection-notice";
import {
  call,
  client,
  ConnectionError,
  demo,
  Data,
  Input,
  ledger,
  money,
  stamp,
  calendarDate,
  confirmationNumber,
  confirmationLookup,
  anniversary,
  invoiceNumber,
  bookingNames,
  calendarDays,
  outDate,
  endOfStay,
  time,
  day,
  labels,
  sum,
  Rental,
  BookingWindow,
} from "./model";
import { Availability } from "./availability";
import { ChangeLog } from "./history";
import { ReservationNames, ReservationFields, ProfileFields } from "./editors";
import { Reports, type ReportSource } from "./reports";
import { Navigation, pages } from "./navigation";
import { HostedGate } from "./hosted-gate";
import { LoginBrand } from "./login-brand";
import { compress as prepareImage } from "./inspections";
import { MigrationCenter } from "./migration";
import { Team } from "./team";
import { Performance } from "./performance-view";
import { Inspections } from "./inspections";
import { ReservationCalendar } from "./calendar";
import { Lot } from "./lot";
import { Documents } from "./documents";

function StayPrice({
  defaultPlan,
  op,
  requested,
  stay,
}: {
  op: string;
  defaultPlan?: "monthly" | "lease";
  requested?: BookingWindow;
  stay?: Rental;
}) {
  const [plan, setPlan] = useState<string>(defaultPlan || "standard");
  const [arrival, setArrival] = useState(requested?.arrival || "");
  const [departure, setDeparture] = useState(requested?.departure || "");
  const today = day(new Date());
  const start =
    op === "reserve" ? arrival : stay ? day(stay.checked_in) : today;
  const end = stay ? outDate(stay) || today : departure;
  const [customRate, setCustomRate] = useState("");
  const custom = plan === "custom";
  const rate = custom ? Number(customRate) : dailyRate;
  const days =
    stay?.departure && !stay.departure_date
      ? Math.max(
          1,
          Math.ceil(
            (Date.parse(stay.departure) - Date.parse(stay.checked_in)) /
              86400000,
          ),
        )
      : calendarDays(start, end);
  return (
    <>
      {op === "reserve" && (
        <label>
          Arrival date *
          <input
            type="date"
            min={day(new Date())}
            required
            name="arrival"
            value={arrival}
            onChange={(e) => setArrival(e.target.value)}
          />
        </label>
      )}
      {!stay && (
        <label>
          Departure date {op === "reserve" ? "*" : ""}
          <input
            type="date"
            min={day(new Date())}
            name="departure"
            required={op === "reserve" || plan === "standard" || custom}
            value={departure}
            onChange={(e) => setDeparture(e.target.value)}
          />
        </label>
      )}
      <fieldset className="stayPrice">
        <legend>Parking rate</legend>
        <label>
          Rate plan
          <select
            disabled={!!defaultPlan}
            data-draft="ratePlanChoice"
            value={plan}
            onChange={(e) => {
              setPlan(e.target.value);
              if (e.target.value === "monthly" && start && !departure && !stay)
                setDeparture(anniversary(start, 1, -1));
            }}
          >
            <option value="standard">Daily · {money(dailyRate)}</option>
            <option value="custom">Daily · Custom rate</option>
            <option value="monthly">Monthly · Custom rate</option>
            {op === "reserve" && (
              <option value="lease">Fixed-term lease</option>
            )}
            {op === "walk" && <option value="pending">Set price later</option>}
          </select>
        </label>
        {plan !== "pending" && (
          <input
            type="hidden"
            name="ratePlan"
            value={custom ? "standard" : plan}
          />
        )}
        {plan === "pending" ? (
          <small>Set the agreed price before checkout.</small>
        ) : plan === "lease" ? (
          <>
            <label>
              Full lease amount ($) *
              <input
                name="price"
                type="number"
                step="0.01"
                min="0.01"
                required
              />
            </label>
            <small>
              One agreed total. This space stays leased through the departure
              date, including days the truck is away. No visit tracking.
            </small>
          </>
        ) : plan === "monthly" ? (
          <>
            <label>
              Agreed monthly amount ($) *
              <input
                name="price"
                type="number"
                min="0.01"
                step="0.01"
                inputMode="decimal"
                required
              />
            </label>
            <small>
              One charge now. Staff confirm each renewal.
              {start &&
                " Next anniversary " +
                  calendarDate(anniversary(start, 1)) +
                  "."}
            </small>
            {start && !stay && end !== anniversary(start, 1, -1) && (
              <button
                type="button"
                onClick={() => setDeparture(anniversary(start, 1, -1))}
              >
                Use one month through {calendarDate(anniversary(start, 1, -1))}
              </button>
            )}
          </>
        ) : (
          <>
            {custom && (
              <label>
                Rate per day ($) *
                <input
                  name="dailyRate"
                  type="number"
                  min="0.01"
                  step="0.01"
                  inputMode="decimal"
                  required
                  value={customRate}
                  onChange={(e) => setCustomRate(e.target.value)}
                />
              </label>
            )}
            {days > 0 ? (
              rate > 0 && (
                <>
                  <output aria-live="polite">
                    {days} {days === 1 ? "day" : "days"} × {money(rate)}{" "}
                    <strong>{money(dailyTotal(days, rate))}</strong>
                  </output>
                  <input
                    type="hidden"
                    name="price"
                    value={dailyTotal(days, rate)}
                  />
                </>
              )
            ) : (
              <small>
                Enter the stay dates to see the total. For an open-ended
                walk-in, choose Set price later.
              </small>
            )}
            <small>
              {stay && !stay.departure ? "Through today. " : ""}Same-day and
              overnight stays each count as one day.
            </small>
          </>
        )}
      </fieldset>
      {!stay &&
        (plan === "monthly" ? (
          <input type="hidden" name="terms" value="advance" />
        ) : (
          <label>
            Payment terms
            <select name="terms">
              <option value="departure">At departure</option>
              <option value="advance">Advance</option>
            </select>
          </label>
        ))}
    </>
  );
}

function EditDates({
  stay,
  d,
  busy,
  error,
  save,
  back,
}: {
  stay: Rental;
  d: Data;
  busy: boolean;
  error: string;
  save: (e: FormEvent<HTMLFormElement>) => void;
  back: () => void;
}) {
  const [original] = useState(stay);
  const reserved = original.state === "reserved";
  const initialDate = day(original.checked_in || original.arrival);
  const [arrival, setArrival] = useState(initialDate);
  const today = day(new Date());
  const [departure, setDeparture] = useState(
    !reserved &&
      original.daily_rate &&
      outDate(original) &&
      outDate(original) < today
      ? today
      : outDate(original),
  );
  const { customer, paid, fits } = ledger(d);
  const start = reserved
    ? arrival
    : day(original.rate_start || original.checked_in);
  const days = calendarDays(start, departure);
  const total = original.daily_rate
    ? dailyTotal(days, original.daily_rate)
    : original.price;
  const received = paid(stay) + discountTotal(stay);
  // Extra charges stay on the invoice whatever the dates.
  const extras = chargeTotal(stay);
  const changed = arrival !== initialDate || departure !== outDate(original);
  const stale =
    original.state !== stay.state ||
    original.space !== stay.space ||
    original.arrival !== stay.arrival ||
    original.departure !== stay.departure ||
    original.price !== stay.price;
  let warning = "";
  if (stale)
    warning = "This stay changed. Go back and review it before editing.";
  else if (!arrival || !departure) warning = "Choose the new dates.";
  else if (reserved && arrival < today)
    warning = "Choose today or a later arrival.";
  else if (departure < today || departure < arrival)
    warning = "Departure must be today or later and cannot precede arrival.";
  else if (!days) warning = "Departure is before the start of the quoted stay.";
  else if (
    changed &&
    !fits(
      stay.space,
      reserved
        ? Math.max(Date.now(), Date.parse(stamp(arrival + "T00:00")))
        : Date.now(),
      endOfStay(departure),
      stay.id,
      !reserved,
    )
  )
    warning =
      "This space is unavailable for those dates. Choose different dates or move the stay first.";
  else if (total != null && total + extras < received)
    warning =
      "The new total is below payments received. Review payments before shortening this stay.";
  return (
    <form onSubmit={save}>
      <p>
        <strong>
          Space {original.space} · {customer(original.customer).name}
        </strong>
        <br />
        {calendarDate(initialDate)} – {calendarDate(outDate(original))}
      </p>
      <input type="hidden" name="revision" value={original.revision} />
      <input type="hidden" name="previousArrival" value={original.arrival} />
      <input
        type="hidden"
        name="previousDeparture"
        value={original.departure || ""}
      />
      <input type="hidden" name="previousSpace" value={original.space} />
      <input type="hidden" name="previousState" value={original.state} />
      {reserved ? (
        <label>
          Arrival date
          <input
            type="date"
            name="arrival"
            required
            min={today}
            value={arrival}
            onChange={(e) => setArrival(e.target.value)}
          />
        </label>
      ) : (
        <p>
          Checked in {calendarDate(initialDate)}. Only departure can change.
        </p>
      )}
      <label>
        Departure date
        <input
          type="date"
          name="departure"
          min={arrival > today ? arrival : today}
          required
          value={departure}
          onChange={(e) => setDeparture(e.target.value)}
        />
      </label>
      <small>
        The space is held through the departure date unless checked out earlier.
      </small>
      {days > 0 && (
        <fieldset className="stayPrice">
          <legend>Updated charges</legend>
          <small>
            {original.daily_rate
              ? days +
                (days === 1 ? " day" : " days") +
                " × " +
                money(original.daily_rate)
              : original.price == null
                ? "Price pending"
                : "Agreed rate unchanged"}
          </small>
          {total != null && (
            <>
              <output>
                Current total <span>{money(original.price)}</span>
              </output>
              {original.daily_rate && total > original.price ? (
                <output>
                  Extra days × {money(original.daily_rate)}
                  <strong>
                    {Math.round((total - original.price) / original.daily_rate)}{" "}
                    days · +{money(total - original.price)}
                  </strong>
                </output>
              ) : null}
              <output>
                New total <strong>{money(total)}</strong>
              </output>
              {extras > 0 && (
                <output>
                  Extra charges <span>{money(extras)}</span>
                </output>
              )}
              <output>
                Paid <span>{money(paid(stay))}</span>
              </output>
              {discountTotal(stay) > 0 && (
                <output>
                  Discount <span>{money(discountTotal(stay))}</span>
                </output>
              )}
              <output aria-live="polite">
                {total + extras >= received ? "Balance due" : "Excess payment"}{" "}
                <strong>{money(Math.abs(total + extras - received))}</strong>
              </output>
            </>
          )}
        </fieldset>
      )}
      {(warning || error) && <p role="alert">{warning || error}</p>}
      <button disabled={busy || !changed || !!warning} className="primary">
        {busy ? "Saving…" : "Save dates"}
      </button>
      <button type="button" disabled={busy} onClick={back}>
        Back to stay
      </button>
    </form>
  );
}

function RevisedDeparture({ stay }: { stay: Rental }) {
  const [value, setValue] = useState("");
  const days =
    value && stay.rate_start && stay.daily_rate
      ? Math.max(
          stay.billed_days || 1,
          calendarDays(day(stay.rate_start), value),
        )
      : 0;
  const total = dailyTotal(days, stay.daily_rate || 0);
  return (
    <>
      <label>
        Departure date *
        <input
          type="date"
          min={day(new Date())}
          name="departure"
          required
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
      </label>
      {days > 0 && stay.daily_rate && (
        <output aria-live="polite">
          {total > stay.price && (
            <>Extra parking +{money(total - stay.price)} · </>
          )}
          Updated total for {days} {days === 1 ? "day" : "days"} ·{" "}
          {money(total)}
        </output>
      )}
    </>
  );
}

function rateLine(r: Rental) {
  return r.rate_plan === "monthly"
    ? "Custom monthly rate"
    : r.daily_rate && r.billed_days
      ? `${r.billed_days} × ${money(r.daily_rate)} daily${r.rate_plan === "credit" ? " · Previous card rate" : ""}`
      : "";
}

const longDate = (date: string) =>
  new Date(date + "T12:00:00Z").toLocaleDateString("en-US", {
    timeZone: "UTC",
    weekday: "long",
    month: "short",
    day: "numeric",
  });

function FrontDesk({
  q,
  reload,
  request,
  d,
  show,
  book,
  filter,
}: {
  d: Data;
  show: (r: Rental) => void;
  book: () => void;
  q: string;
  reload: () => Promise<void>;
  request: (item: DeskItem) => void;
  filter: (r: Rental) => boolean;
}) {
  const [queue, setQueue] = useState<DeskList | number>("arrivals");
  // Arrivals and departures for another day; undefined follows today.
  const [picked, setPicked] = useState<string>();
  const { customer, vehicle, balance } = ledger(d);
  const now = new Date(),
    today = day(now);
  const date = picked || today,
    isToday = date === today,
    past = date < today;
  const lists = deskLists(d, date, now);
  const onDay = isToday
    ? ""
    : " " + (past ? "on" : "for") + " " + longDate(date);
  const queues: {
    key: DeskList;
    name: string;
    empty: string;
    items: Rental[];
  }[] = [
    {
      key: "arrivals",
      name: "Arrivals",
      empty: isToday
        ? "No outstanding arrivals through today."
        : "No arrivals" + (past ? "" : " scheduled") + onDay + ".",
      items: lists.arrivals,
    },
    {
      key: "departures",
      name: "Departures",
      empty: isToday
        ? "No more departures scheduled today."
        : "No departures" + (past ? "" : " scheduled") + onDay + ".",
      items: lists.departures,
    },
    {
      key: "staying",
      name: "Staying",
      empty: "No trucks are checked in right now.",
      items: lists.staying,
    },
    {
      key: "overdue",
      name: "Overdue",
      empty: "No trucks past their departure time.",
      items: lists.overdue,
    },
  ];
  const dated = queue === "arrivals" || queue === "departures";
  const current = queues.find((x) => x.key === queue) || queues[0];
  const list = current.key;
  // Staying reads like the lot, by space; the other lists go by time.
  const order = (r: Rental) =>
    list === "staying"
      ? r.space || Infinity
      : Date.parse(
          list === "arrivals"
            ? r.checked_in || r.arrival
            : (r.state === "closed" && r.checked_out) || r.departure,
        );
  const items = current.items
    .filter(filter)
    .sort((a, b) => order(a) - order(b));
  const statuses = new Map(
    items.map((r) => [r.id, deskStatus(r, list, date, now)] as const),
  );
  const count = (label: string) =>
    items.filter((r) => statuses.get(r.id)?.label === label).length;
  const staying = [
    items.length + " checked in now",
    count("Due out today") && count("Due out today") + " due out today",
    count("Overdue") && count("Overdue") + " overdue",
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <section className="desk">
      <div className="deskTop">
        <strong>
          {now.toLocaleDateString("en-US", {
            timeZone: "America/New_York",
            weekday: "long",
            month: "short",
            day: "numeric",
          })}{" "}
          · ET
        </strong>
        <button className="primary" onClick={book}>
          <CalendarSearch size={17} />
          Find a space
        </button>
      </div>
      <div className="deskQueues" role="group" aria-label="Front desk lists">
        {queues.map(({ key, name, items }) => (
          <button
            key={key}
            aria-pressed={queue === key}
            onClick={() => setQueue(key)}
          >
            {name}
            <b>{items.filter(filter).length}</b>
          </button>
        ))}
        {["Waiting list", "Shift notes", "Activity"].map((name, i) => (
          <button
            key={name}
            aria-pressed={queue === i + 3}
            onClick={() => setQueue(i + 3)}
          >
            {name}
            {i < 2 && (
              <b>
                {
                  d.desk.filter(
                    (x) => x.kind === (i === 0 ? "wait" : "handover"),
                  ).length
                }
              </b>
            )}
          </button>
        ))}
      </div>
      {dated && (
        <div
          className="deskDate"
          role="group"
          aria-label="Date for arrivals and departures"
        >
          <button
            aria-label="Previous day"
            onClick={() => setPicked(shiftDay(date, -1))}
          >
            <ChevronLeft size={18} aria-hidden />
          </button>
          <input
            type="date"
            aria-label="Show arrivals and departures for"
            value={date}
            onChange={(e) => setPicked(e.target.value || undefined)}
          />
          <button
            aria-label="Next day"
            onClick={() => setPicked(shiftDay(date, 1))}
          >
            <ChevronRight size={18} aria-hidden />
          </button>
          {isToday ? (
            <span className="deskDay">Today</span>
          ) : (
            <button onClick={() => setPicked(undefined)}>Today</button>
          )}
        </div>
      )}
      {typeof queue === "number" ? (
        <DeskTools
          key={queue}
          q={q}
          d={d}
          reload={reload}
          show={show}
          tab={queue}
          book={request}
        />
      ) : (
        <>
          <div role="status">
            {!isToday && dated && items.length > 0 && (
              <p className="deskSummary">
                {items.length} {list === "arrivals" ? "arrival" : "departure"}
                {items.length === 1 ? "" : "s"} {onDay.trim()}
              </p>
            )}
            {list === "staying" && items.length > 0 && (
              <p className="deskSummary">{staying}</p>
            )}
            {!items.length && (
              <p>
                {current.items.length ? "No matching stays." : current.empty}
              </p>
            )}
          </div>
          {items.map((r) => {
            const truck = vehicle(r.vehicle);
            const status = statuses.get(r.id) || deskStatus(r, list, date, now);
            const due = balance(r);
            return (
              <button className="deskRow" key={r.id} onClick={() => show(r)}>
                <strong>{r.space ? "#" + r.space : "Unassigned"}</strong>
                <span>
                  {bookingNames(customer(r.customer), r).label}
                  <small>{confirmationNumber(r.id)}</small>
                  <small>
                    {[
                      truck?.plate,
                      truck?.unit && "Unit " + truck.unit,
                      truck?.trailer && "Trailer " + truck.trailer,
                    ]
                      .filter(Boolean)
                      .join(" · ") || "Vehicle pending"}
                  </small>
                </span>
                <span className={status.late ? "deskLate" : ""}>
                  {status.label}
                  <small>
                    {list === "staying"
                      ? stayWindow(r, now)
                      : status.at
                        ? time(status.at)
                        : calendarDate(status.date)}
                  </small>
                </span>
                <span>
                  {r.price == null
                    ? "Price pending"
                    : due < 0
                      ? money(-due) + " credit"
                      : due
                        ? money(due) + " due"
                        : "Paid"}
                </span>
                <ChevronRight aria-hidden size={17} />
              </button>
            );
          })}
        </>
      )}
    </section>
  );
}
const names: Record<string, string> = {
  price: "Set agreed price",
  reserve: "Reserve space",
  walk: "Walk-in check-in",
  priorWalk: "Backdated check-in",
  checkin: "Check in",
  undoCheckin: "Undo check-in",
  checkout: "Check out",
  backdate: "Backdated checkout",
  cancel: "Cancel reservation",
  endLease: "End lease early",
  renew: "Renew month",
  noShow: "Mark no-show",
  reschedule: "Edit dates",
  details: "Edit reservation",
  editProfile: "Edit profile",
  editVehicle: "Edit vehicle",
  move: "Move vehicle",
  block: "Block space",
  unblock: "Reopen space",
  layout: "Save position",

  expense: "Record expense",
  customer: "Add customer",
  vehicle: "Add vehicle",
  contact: "Add contact",
  authorize: "Authorize driver",
  revokeDriver: "Revoke driver",
  payment: "Record payment",
  refund: "Record refund",
  correction: "Reverse payment amount",
};
export default function Page() {
  return localTrial ? (
    <TrialGate>
      <Session />
    </TrialGate>
  ) : client ? (
    <HostedGate>
      <Session />
    </HostedGate>
  ) : (
    <Session />
  );
}
function Session() {
  const [d, D] = useState<Data>(),
    [error, E] = useState(""),
    [lost, setLost] = useState(false),
    [seen, setSeen] = useState(0),
    [ready, R] = useState(false);
  const started = useRef(0),
    settled = useRef(0);
  async function load() {
    const turn = ++started.current;
    // A slow reply must not replace the result of a later refresh.
    const current = () => {
      if (turn < settled.current) return false;
      settled.current = turn;
      return true;
    };
    try {
      if (client) {
        const { data, error } = await client.auth.getSession();
        if (error && isAuthRetryableFetchError(error))
          throw new ConnectionError();
        if (!data.session) return;
      } else if (!demo) return;
      const next = await call("read");
      if (!current()) return;
      D(next);
      setSeen(Date.now());
      setLost(false);
      E("");
    } catch (e) {
      if (!current()) return;
      const offline = e instanceof ConnectionError;
      setLost(offline);
      E(
        offline
          ? "Can’t reach GT Parking. Check the connection. This page keeps trying."
          : (e as Error).message,
      );
      // Keep the lot and any open form through a dropped connection. A refusal,
      // such as an expired session or disabled access, still closes them.
      if (!offline) D(undefined);
    } finally {
      R(true);
    }
  }
  useEffect(() => {
    load();
    const t = setInterval(load, 30000);
    window.addEventListener("online", load);
    window.addEventListener("offline", load);
    return () => {
      clearInterval(t);
      window.removeEventListener("online", load);
      window.removeEventListener("offline", load);
    };
  }, []);
  if (!d)
    return (
      <main className="login" aria-busy={!ready}>
        <LoginBrand />
        <div className="loginBody">
          {!ready ? (
            <p className="loginLead loginLoading">
              <Truck size={18} aria-hidden="true" />
              Opening lot…
            </p>
          ) : client ? (
            <>
              {lost && (
                <button className="primary" onClick={load}>
                  Try again
                </button>
              )}
              <button onClick={signOut}>Sign out</button>
            </>
          ) : demo ? (
            <p className="loginLead">Demo unavailable</p>
          ) : (
            <p className="loginLead">Configure Supabase to sign in.</p>
          )}
          <p role="alert">{error}</p>
        </div>
      </main>
    );
  return (
    <Office
      key={d.me + ":" + d.employees.find((e) => e.id === d.me)?.role}
      d={d}
      reload={load}
      staleSince={lost ? seen : 0}
    />
  );
}
function Office({
  d,
  reload,
  staleSince,
}: {
  d: Data;
  reload: () => Promise<void>;
  // When the last good refresh was, while the server is out of reach.
  staleSince: number;
}) {
  useEffect(() => {
    const dialog = document.querySelector<HTMLDialogElement>("dialog.shade");
    if (dialog && !dialog.open) dialog.showModal();
  });
  // After a reload or a new sign-in by the same employee, reopen the page and
  // panel they had open, with any unfinished new-record form (see resume.ts).
  const [resume] = useState(() => resumeFrom(d));
  const draft = useRef<Field[] | undefined>(resume?.fields),
    filling = useRef<Field[] | undefined>(resume?.fields),
    sending = useRef(false);
  const [restored, setRestored] = useState(false),
    [formKey, setFormKey] = useState(0);
  const [contactId, setContactId] = useState(0),
    [newCompany, setNewCompany] = useState(false),
    [bookFor, setBookFor] = useState(resume?.bookFor ?? 0);
  const [contractPlan, setContractPlan] = useState<
    "monthly" | "lease" | undefined
  >(resume?.contractPlan);
  const [invoiceMonth, setInvoiceMonth] = useState<number>();
  const [groupDocuments, setGroupDocuments] = useState(!!resume?.group);
  const [noShowRevision, setNoShowRevision] = useState("");
  const [waiting, setWaiting] = useState<DeskItem | undefined>(resume?.waiting),
    [input, setInput] = useState<Record<string, string>>({});
  const [requested, setRequested] = useState<BookingWindow | undefined>(
    resume?.requested,
  );
  const [page, P] = useState(resume?.page ?? 0),
    [op, O] = useState(resume?.op ?? ""),
    [id, I] = useState(resume?.id ?? 0),
    [space, S] = useState(resume?.space ?? 0),
    [cid, C] = useState(resume?.cid ?? 0),
    [vid, V] = useState(resume?.vid ?? 0),
    [original, A] = useState(resume?.original ?? 0),
    [q, Q] = useState(""),
    [err, E] = useState(""),
    [busy, B] = useState(false),
    [receipt, H] = useState(""),
    [from, F] = useState(day(new Date()).slice(0, 8) + "01"),
    [to, T] = useState(day(new Date()));
  const { customer, vehicle, paid, balance, status, active, live, late, fits } =
    ledger(d);
  const me = d.employees.find((e) => e.id === d.me)!,
    admin = me.role === "admin",
    supervisor = admin || me.role === "manager";
  const r = d.rentals.find((r) => r.id === id),
    s = d.spaces[space - 1],
    c = customer(cid);
  const staff = (id: string) => d.employees.find((e) => e.id === id)?.name;
  function persist() {
    saveWorkspace({
      who: d.me,
      at: Date.now(),
      page,
      op,
      id,
      space,
      cid,
      vid,
      original,
      bookFor,
      contractPlan,
      group: groupDocuments,
      waitId: waiting?.id,
      requested,
      fields: keepsDraft(op) ? draft.current : undefined,
      sending: sending.current,
    });
  }
  // Cheap enough to run after every render, and never misses a change.
  useEffect(persist);
  useEffect(() => {
    const fields = filling.current;
    if (!fields) return;
    let passes = 0,
      total = 0,
      timer = 0;
    // Dependent fields (company name, monthly amount) appear only after the
    // fields they depend on are back, so repeat until nothing changes.
    function run() {
      const form = document.querySelector<HTMLFormElement>(
        "dialog.shade article form",
      );
      const changed = form ? refill(form, fields!) : 0;
      total += changed;
      if (changed && ++passes < 5) {
        timer = window.setTimeout(run, 60);
        return;
      }
      filling.current = undefined;
      if (form) draft.current = snapshot(form);
      if (total) setRestored(true);
    }
    timer = window.setTimeout(run, 0);
    return () => window.clearTimeout(timer);
  }, []);
  function saveDraft(form: HTMLFormElement) {
    if (filling.current || !keepsDraft(op)) return;
    draft.current = snapshot(form);
    persist();
  }
  function startOver() {
    if (booking) {
      C(page === 7 ? bookFor : 0);
      V(0);
    }
    open(op);
    setFormKey((k) => k + 1);
  }
  function open(action: string) {
    draft.current = filling.current = undefined;
    setRestored(false);
    if (action === "checkout" || action === "backdate") void reload();
    setInvoiceMonth(undefined);
    setGroupDocuments(false);
    if (["noShow", "endLease", "undoCheckin"].includes(action))
      setNoShowRevision(r?.revision || "");
    setInput({});
    setNewCompany(false);
    E("");
    O(action);
  }
  function choose(n: number, dates?: BookingWindow) {
    setRequested(dates);
    S(n);
    I(0);
    C(page === 7 ? bookFor : 0);
    V(0);
    open(
      page === 6
        ? "layout"
        : !dates
          ? "space"
          : dates.arrival === null
            ? "walk"
            : "reserve",
    );
  }
  const [source, setSource] = useState<ReportSource>();
  function report(from: ReportSource) {
    open("");
    Q("");
    setSource(from);
    P(12);
  }
  function show(r: Rental) {
    I(r.id);
    S(r.space);
    C(r.customer);
    open("stay");
  }
  // One invoice, confirmation or link for every space booked together.
  function groupDocumentsFor(r: Rental) {
    I(r.id);
    S(r.space);
    C(r.customer);
    open("documents");
    setGroupDocuments(true);
  }
  function editCustomer(n: number) {
    C(n);
    V(0);
    I(0);
    S(0);
    open("editProfile");
  }
  function person(n: number) {
    C(n);
    V(0);
    I(0);
    S(0);
    open("person");
  }
  const btn = (key: string) => (
    <button type="button" onClick={() => open(key)}>
      {names[key]}
    </button>
  );
  const field = (
    name: string,
    label: string,
    required = false,
    type = "text",
    value?: number | string,
  ) => (
    <label>
      {label}
      {required ? " *" : ""}
      <input
        name={name}
        type={type}
        required={required}
        defaultValue={value}
        step={type === "number" ? "0.01" : undefined}
        min={type === "number" ? 0 : undefined}
      />
    </label>
  );
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    B(true);
    E("");
    try {
      const data = new FormData(e.currentTarget),
        p: Input = {};
      for (const [k, v] of data.entries())
        if (typeof v === "string" && v.trim())
          p[k === "arrival" || k === "departure" ? k + "Date" : k] = v.trim();
      if (booking && !cid && newCompany) {
        if (!p.name || !p.companyName)
          throw Error("Enter the person’s name and the fleet account name.");
        p.bookingName = p.name;
        p.name = p.companyName;
      }
      if (op === "details" && data.has("companyName"))
        p.companyName = String(data.get("companyName") || "").trim();
      if (data.has("bookingName") && !p.bookingName)
        throw Error("Enter the person’s name.");
      if (op === "editProfile" && !p.name)
        throw Error("Enter a customer name.");
      if (op === "editProfile" && !data.has("company")) p.company = "off";
      if (op === "editProfile")
        p.billingAddress = String(data.get("billingAddress") || "").trim();
      if (["authorize", "revokeDriver"].includes(op) && contactId)
        p.contact = contactId;
      if (p.ratePlan && !p.price)
        throw Error("Check the arrival and departure dates.");
      const file = data.get("receipt");
      if (file instanceof File && file.size) {
        if (
          file.size > 1000000 ||
          !["image/png", "image/jpeg"].includes(file.type)
        )
          throw Error("Use a PNG or JPEG up to 1 MB.");
        p.receipt = await prepareImage(file, true);
      }
      if (booking || ["layout", "block", "unblock"].includes(op))
        p.space = space;
      if (
        [
          "reserve",
          "walk",
          "priorWalk",
          "vehicle",
          "contact",
          "authorize",
          "revokeDriver",
        ].includes(op) &&
        cid
      )
        p.customer = cid;
      if (booking && vid) p.vehicle = vid;
      if (
        [
          "move",
          "checkin",
          "undoCheckin",
          "checkout",
          "endLease",
          "renew",
          "backdate",
          "noShow",
          "cancel",
          "reschedule",
          "details",
          "price",
          "payment",
        ].includes(op)
      )
        p.rental = id;
      if (["refund", "correction"].includes(op)) p.original = original;
      if (
        op === "priorWalk" &&
        (!supervisor || !p.actualArrival || !p.reason || !p.confirmPrior)
      )
        throw Error("Review the original arrival, reason and balance.");
      if (booking || ["move", "reschedule", "checkin"].includes(op)) {
        const now = Date.now(),
          immediate = walkIn || op === "checkin" || r?.state === "active";
        const start =
          op === "priorWalk"
            ? Date.parse(String(p.actualArrival))
            : immediate
              ? now
              : p.arrivalDate
                ? Math.max(now, Date.parse(stamp(p.arrivalDate + "T00:00")))
                : Date.parse(r!.arrival);
        const end = p.departureDate
          ? endOfStay(String(p.departureDate))
          : r?.departure
            ? Date.parse(r.departure)
            : Infinity;
        if (
          !(end > start) ||
          (p.arrivalDate && String(p.arrivalDate) < day(new Date()))
        )
          throw Error("Check the arrival and departure dates.");
        if (!fits(Number(p.space || space), start, end, id, immediate))
          throw Error("This space is already assigned for that time.");
      }
      if (
        op === "reserve" &&
        page === 7 &&
        contractPlan &&
        p.ratePlan !== contractPlan
      )
        throw Error("Check the agreement type.");
      if (booking && waiting && page === 7) {
        if (!d.desk.some((item) => item.id === waiting.id))
          throw Error(
            "This request was handled. Close this form and unlink the request.",
          );
        p.waitId = waiting.id;
      }
      if (op === "payment") {
        const parts = ["", "1", "2"]
          .filter((k) => p["method" + k])
          .map((k) => ({
            method: p["method" + k],
            amount: p["amount" + k],
            note: p["note" + k],
          }));
        if (
          parts.some((part) => part.method === "SquareFee") &&
          (!p.confirmCardFee || !p.cardRate || !(Number(p.cardFee) > 0))
        )
          throw Error("Review the card fee and confirm the total paid.");
        p.parts = JSON.stringify(parts);
      }
      if (
        op === "backdate" &&
        (!supervisor || !p.actualCheckout || !p.reason || !p.confirmBackdate)
      )
        throw Error("Confirm the actual departure and reason.");
      sending.current = true;
      persist();
      const result = await call(op === "payment" ? "collect" : op, p);
      await reload();
      if (op === "details") C(Number(p.customer));
      if (booking) {
        setBookFor(0);
        setContractPlan(undefined);
        setWaiting(undefined);
      }
      if (
        [
          "editProfile",
          "editVehicle",
          "contact",
          "vehicle",
          "customer",
          "authorize",
          "revokeDriver",
        ].includes(op)
      ) {
        if (op === "editProfile") Q("");
        person(result.customer || cid);
        return;
      }
      if (result.rental) {
        I(result.rental);
        S(Number(p.space || space));
        open("stay");
      } else open("");
    } catch (e) {
      E((e as Error).message);
      if (
        booking ||
        [
          "renew",
          "noShow",
          "undoCheckin",
          "reschedule",
          "details",
          "editProfile",
          "editVehicle",
        ].includes(op)
      )
        await reload();
    } finally {
      sending.current = false;
      B(false);
    }
  }
  const normalize = (v: string) => v.toLowerCase().replace(/[\s()-]/g, "");
  const matches = (n: number) =>
    normalize(
      [
        customer(n).name,
        customer(n).phone,
        customer(n).email,
        ...d.vehicles
          .filter((v) => v.customer === n)
          .flatMap((v) => [v.plate, v.unit, v.trailer]),
        ...d.contacts
          .filter((v) => v.customer === n)
          .flatMap((v) => [v.name, v.phone]),
      ].join(" "),
    ).includes(normalize(q));
  const matchStay = (a: Rental) =>
    matches(a.customer) ||
    normalize(bookingNames(customer(a.customer), a).label).includes(
      normalize(q),
    );
  const financial = useMemo(() => financialData(d), [d]);
  const confirmationResults = confirmationLookup(
    q,
    [1, 4, 5, 13].includes(page) ? financial.rentals : d.rentals,
  );
  const rows = (list: Rental[]) =>
    list.length ? (
      list.map((a) => (
        <button key={a.id} className="row stayRow" onClick={() => show(a)}>
          <b>#{a.space}</b>
          <span>
            {bookingNames(customer(a.customer), a).label}
            <small>
              {confirmationNumber(a.id)} ·{" "}
              {a.no_show
                ? "no-show"
                : a.lease_type
                  ? "Lease · " + (a.state === "closed" ? "ended" : "held")
                  : a.state}{" "}
              · {vehicle(a.vehicle)?.plate} <br /> Arrival{" "}
              {calendarDate(day(a.checked_in || a.arrival))}
              <br /> Expected out {calendarDate(outDate(a))}
            </small>
          </span>
          <span className="grow" />
          {a.price == null ? "Price pending" : money(balance(a)) + " due"}
        </button>
      ))
    ) : (
      <p>No matching stays.</p>
    );
  const range = (v: string) => v >= from && v <= to;
  const payments = financial.payments.filter((p) => range(day(p.created))),
    expenses = financial.expenses.filter((x) => range(x.day));
  const assigned = live
    .filter((a) => a.space === space)
    .sort((a, b) => Date.parse(a.arrival) - Date.parse(b.arrival));
  // The stay to act on from the space summary: the truck parked there, or a
  // reservation due today. Same conditions as the buttons in the stay panel.
  const today = day(new Date());
  const current =
    assigned.find((a) => a.state === "active") ??
    assigned.find(
      (a) => a.state === "reserved" && !a.lease_type && day(a.arrival) <= today,
    );
  // Open now, with reservations on later days only. Staff may still block it.
  const reservedLater =
    assigned.length > 0 &&
    assigned.every((a) => a.state === "reserved" && day(a.arrival) > today)
      ? calendarDate(day(assigned[0].arrival))
      : "";
  const quick = (a: Rental) =>
    [
      !a.lease_type &&
        a.state === "reserved" &&
        day(a.arrival) <= today &&
        "checkin",
      a.state !== "cancelled" &&
        (a.price == null || balance(a) > 0) &&
        "payment",
      a.state === "active" && (a.price == null ? "price" : "checkout"),
      !a.lease_type && !a.months?.length && "reschedule",
    ].filter((k): k is string => !!k);
  const dates = (
    <div className="inline">
      <label>
        From
        <input type="date" value={from} onChange={(e) => F(e.target.value)} />
      </label>
      <label>
        Through
        <input
          type="date"
          value={to}
          min={from}
          onChange={(e) => T(e.target.value)}
        />
      </label>
    </div>
  );
  const paymentsList = (list: Data["payments"]) =>
    list.map((a) => {
      const b = d.rentals.find((x) => x.id === a.rental)!;
      return (
        <div className="row receiptRow" key={a.id}>
          <button onClick={() => show(b)}>
            #{b.space} {bookingNames(customer(b.customer), b).label}
            <small>{confirmationNumber(b.id)}</small>
          </button>
          <span>
            {a.method} · {a.is_advance ? "Parking advance" : a.kind} #{a.id}{" "}
            {a.original ? "against #" + a.original : ""}
            <small>
              {time(a.created)} · {staff(a.employee)}{" "}
              {b.months?.length
                ? invoiceNumber(b.id, (a.billing_month || 1) - 1)
                : ""}{" "}
              {a.note}
            </small>
          </span>
          <b>{money(a.amount)}</b>
          {supervisor && a.amount > 0 && (
            <button
              onClick={() => {
                A(a.id);
                I(0);
                open("adjust");
              }}
            >
              Adjust
            </button>
          )}
        </div>
      );
    });
  const actionTitle =
    op === "cancel" && r?.state === "closed" ? "Cancel closed stay" : names[op];
  const showForm =
    names[op] &&
    op !== "reschedule" &&
    (op !== "priorWalk" || supervisor) &&
    (op !== "undoCheckin" || (!!r?.undo_checkin && !r.undo_checkin.blocked));
  const walkIn = op === "walk" || op === "priorWalk";
  const booking = walkIn || op === "reserve";
  const periodStart = from ? Date.parse(stamp(from + "T00:00")) : 0;
  const periodEnd = to
    ? Math.min(Date.now(), Date.parse(stamp(to + "T23:59:59")))
    : 0;
  const occupiedHours =
    financial.rentals.reduce(
      (total, a) =>
        total +
        (a.checked_in
          ? Math.max(
              0,
              Math.min(
                periodEnd,
                a.checked_out ? Date.parse(a.checked_out) : Date.now(),
              ) - Math.max(periodStart, Date.parse(a.checked_in)),
            )
          : 0),
      0,
    ) / 3600000;
  const capacityHours = ((periodEnd - periodStart) / 3600000) * 130;
  const availability = d.spaces.filter((x) => status(x) === 0).length;
  return (
    <>
      <a className="skipLink" href="#main">
        Skip to main content
      </a>
      <header>
        <strong>
          <em>GT</em> Truck Parking
        </strong>
        <span className="grow" />
        {demo && (
          <mark>{d.reportScope ? "Private trial" : "Fictional demo"}</mark>
        )}
        <span>{me.name}</span>
        {localTrial && <button onClick={() => void lockTrial()}>Lock</button>}
        <button aria-label="Refresh" onClick={reload}>
          <RefreshCw size={16} />
        </button>
        {client && <button onClick={signOut}>Sign out</button>}
      </header>
      <ConnectionNotice since={op ? 0 : staleSince} retry={reload} />
      <Navigation
        page={page}
        admin={admin}
        manager={me.role === "manager"}
        go={(i) => {
          setContractPlan(undefined);
          setWaiting(undefined);
          setBookFor(0);
          setSource(undefined);
          P(i);
          Q("");
        }}
      />
      <main id="main" tabIndex={-1}>
        <div className="heading">
          <h1>{page === 12 ? "Maintenance & incidents" : pages[page]}</h1>
          {page !== 7 &&
            page !== 11 &&
            page !== 12 &&
            page !== 13 &&
            page !== 15 &&
            page !== 14 && (
              <div className="search">
                <Search size={18} />
                <input
                  aria-label="Search by confirmation, space, name, phone or plate"
                  type="search"
                  placeholder="Confirmation, space, name…"
                  value={q}
                  onChange={(e) => Q(e.target.value)}
                />
              </div>
            )}
        </div>
        {d.reportScope && [1, 4, 5, 13].includes(page) && (
          <ReportScope key={page} source={d} reload={reload} manage={admin} />
        )}
        {admin && (
          <MigrationCenter key={d.me} actor={me.name} visible={page === 15} />
        )}
        {page === 15 ? null : confirmationResults ? (
          <section aria-label="Confirmation lookup">
            <h2>Reservation lookup</h2>
            {confirmationResults.length ? (
              rows(confirmationResults)
            ) : (
              <p role="status">No stay found for this confirmation number.</p>
            )}
          </section>
        ) : page === 14 && supervisor ? (
          <Team d={d} reload={reload} show={show} admin={admin} />
        ) : page === 13 ? (
          <Performance key={d.reportScope?.version} d={financial} show={show} />
        ) : page === 12 ? (
          <Reports
            d={d}
            source={source}
            key={JSON.stringify(source)}
            show={show}
            reload={reload}
          />
        ) : page === 11 ? (
          <Inspections d={d} show={show} report={report} />
        ) : page === 10 ? (
          <Contracts
            d={d}
            show={show}
            match={(r) => !q || matchStay(r) || r.space === Number(q)}
            book={(plan) => {
              setContractPlan(plan);
              P(7);
              Q("");
            }}
          />
        ) : page === 8 ? (
          <FrontDesk
            q={q}
            reload={reload}
            request={(item) => {
              setWaiting(item);
              setBookFor(0);
              Q("");
              P(7);
            }}
            d={d}
            show={show}
            book={() => {
              Q("");
              P(7);
            }}
            filter={(r) => !q || matchStay(r) || r.space === Number(q)}
          />
        ) : page === 2 ? (
          <Directory
            d={d}
            open={person}
            edit={editCustomer}
            match={matches}
            add={() => {
              I(0);
              C(0);
              V(0);
              S(0);
              open("customer");
            }}
          />
        ) : page === 4 ? (
          <PaymentsDesk
            key={d.reportScope?.version}
            d={financial}
            reload={reload}
            show={show}
            dates={dates}
            payments={payments}
            match={(a) => !q || matchStay(a) || a.space === Number(q)}
            query={q}
            render={paymentsList}
          />
        ) : q ? (
          <section>
            {d.spaces
              .filter((x) => x.id === Number(q))
              .map((x) => (
                <button key={x.id} onClick={() => choose(x.id)}>
                  Space {x.id} · {labels[status(x)]}
                </button>
              ))}
            {d.customers
              .filter((x) => matches(x.id))
              .map((x) => (
                <button key={x.id} onClick={() => person(x.id)}>
                  {x.name}
                </button>
              ))}
            {rows(
              d.rentals.filter((a) => matchStay(a) || a.space === Number(q)),
            )}
          </section>
        ) : (
          <>
            {(page === 0 || page === 6) && (
              <Lot
                key={page}
                d={d}
                editing={page === 6}
                select={(x) => choose(x.id)}
              />
            )}
            {page === 7 && (
              <>
                {bookFor > 0 && (
                  <section>
                    Booking for <b>{customer(bookFor).name}</b>{" "}
                    <button
                      onClick={() => {
                        P(2);
                        person(bookFor);
                        setBookFor(0);
                      }}
                    >
                      Back to profile
                    </button>
                  </section>
                )}
                {waiting && (
                  <section>
                    Waiting request #{waiting.id} · <b>{waiting.name}</b> ·{" "}
                    {waiting.phone} {waiting.plate} ·{" "}
                    {calendarDate(waiting.arrival)} –{" "}
                    {calendarDate(waiting.departure)}{" "}
                    <button onClick={() => setWaiting(undefined)}>
                      Unlink request
                    </button>
                  </section>
                )}
                <Availability
                  plan={contractPlan}
                  key={contractPlan || waiting?.id || 0}
                  initial={
                    waiting && waiting.departure >= day(new Date())
                      ? {
                          arrival:
                            waiting.arrival < day(new Date())
                              ? day(new Date())
                              : waiting.arrival,
                          departure: waiting.departure,
                        }
                      : undefined
                  }
                  d={d}
                  refresh={reload}
                  reserve={choose}
                />
              </>
            )}
            {page === 9 && (
              <ReservationCalendar d={d} show={show} choose={choose} />
            )}
            {page === 6 && (
              <section>
                <h2>Employee access</h2>
                <button onClick={() => P(14)}>Manage team</button>{" "}
                {admin && (
                  <button onClick={() => P(15)}>Migration Center</button>
                )}
              </section>
            )}
            {page === 5 && dates}
            {page === 1 && (
              <div className="report">
                <section className="currentLot">
                  <div>
                    <h2>
                      {d.reportScope ? "Lot now · all spaces" : "Lot now"}
                    </h2>
                    <strong>
                      {active.length} <small>of 130 occupied</small>
                    </strong>
                  </div>
                  <div className="meter">
                    <b>{Math.round(active.length / 1.3)}% occupied</b>
                    <progress
                      aria-label="Occupied spaces"
                      max={130}
                      value={active.length}
                    />
                  </div>
                  <div>
                    Available without reservations
                    <strong>{availability}</strong>
                  </div>
                  <div>
                    Open-ended stays
                    <strong>{active.filter((a) => !a.departure).length}</strong>
                  </div>
                  <button onClick={() => P(0)}>View map</button>
                </section>
                <div className="period">
                  {dates}
                  <span>Eastern time</span>
                </div>
                {!from || !to || from > to ? (
                  <p role="alert">
                    Choose a start date and an end date on or after it.
                  </p>
                ) : (
                  <>
                    <div className="finance">
                      <section>
                        <h2>Cash activity</h2>
                        <dl>
                          {paymentMethods.map((m) => (
                            <div key={m}>
                              <dt>{m}</dt>
                              <dd>
                                {money(
                                  sum(payments.filter((x) => x.method === m)),
                                )}
                              </dd>
                            </div>
                          ))}
                          <div className="subtotal">
                            <dt>Receipts after adjustments</dt>
                            <dd>{money(sum(payments))}</dd>
                          </div>
                          {Array.from(
                            new Set(expenses.map((x) => x.category)),
                          ).map((m) => (
                            <div key={m}>
                              <dt>{m}</dt>
                              <dd>
                                {money(
                                  sum(expenses.filter((x) => x.category === m)),
                                )}
                              </dd>
                            </div>
                          ))}
                          <div className="subtotal">
                            <dt>Total expenses</dt>
                            <dd>{money(sum(expenses))}</dd>
                          </div>
                          <div className="net">
                            <dt>Net cash</dt>
                            <dd>{money(sum(payments) - sum(expenses))}</dd>
                          </div>
                        </dl>
                        <div className="links">
                          <button onClick={() => P(4)}>Payment history</button>{" "}
                          <button onClick={() => P(13)}>View reports</button>
                          <button onClick={() => P(5)}>Expenses</button>
                        </div>
                      </section>
                      <section>
                        <h2>Outstanding balance</h2>
                        <strong>
                          {money(
                            sum(
                              financial.rentals
                                .filter(
                                  (a) =>
                                    range(day(a.checked_in || a.arrival)) &&
                                    a.price != null,
                                )
                                .map((a) => ({ amount: balance(a) })),
                            ),
                          )}
                        </strong>
                        <p>
                          Current balance for rentals starting in this period.
                          Excludes stays with no agreed price.
                        </p>
                        <h3>Average occupancy</h3>
                        {capacityHours > 0 ? (
                          <p>
                            <b>
                              {((occupiedHours / capacityHours) * 100).toFixed(
                                1,
                              )}
                              %
                            </b>{" "}
                            occupied ·{" "}
                            {(
                              130 *
                              (1 - occupiedHours / capacityHours)
                            ).toFixed(1)}{" "}
                            vacant spaces on average, including blocked and
                            reserved spaces. Based on recorded check-ins.
                          </p>
                        ) : (
                          <p>Select a past or current period.</p>
                        )}
                      </section>
                    </div>
                    <section className="schedule">
                      <h2>Departures</h2>
                      {[true, false].map((overdue) => {
                        const group = financial.rentals
                          .filter((a) => a.state === "active")
                          .filter(
                            (a) =>
                              a.departure &&
                              range(outDate(a)) &&
                              late(a) === overdue,
                          )
                          .sort(
                            (a, b) =>
                              Date.parse(a.departure) - Date.parse(b.departure),
                          );
                        return (
                          <div key={String(overdue)}>
                            <h3
                              className={overdue && group.length ? "late" : ""}
                            >
                              {overdue ? "Past due" : "Upcoming"}{" "}
                              <span>{group.length}</span>
                            </h3>
                            {group.length === 0 ? (
                              <p>
                                {overdue
                                  ? "No late departures in this period."
                                  : "No upcoming departures in this period."}
                              </p>
                            ) : (
                              group.map((a) => (
                                <button
                                  key={a.id}
                                  className="departure"
                                  onClick={() => show(a)}
                                >
                                  <b>#{a.space}</b>
                                  <span>
                                    {
                                      bookingNames(customer(a.customer), a)
                                        .label
                                    }
                                    <small>
                                      {calendarDate(outDate(a))}{" "}
                                      {vehicle(a.vehicle)?.plate}
                                    </small>
                                  </span>
                                  <span>
                                    {a.price == null
                                      ? "Price pending"
                                      : balance(a)
                                        ? money(balance(a)) + " due"
                                        : "Paid"}
                                  </span>
                                </button>
                              ))
                            )}
                          </div>
                        );
                      })}
                    </section>
                  </>
                )}
              </div>
            )}
            {page === 3 && (
              <section>
                <button onClick={() => P(0)}>Choose a space to book</button>
                <h2>Reservations</h2>
                {rows(live.filter((a) => a.state === "reserved"))}
                <h2>Parked</h2>
                {rows(active)}
                <h2>History</h2>
                {rows(d.rentals.filter((a) => !live.includes(a)))}
              </section>
            )}

            {page === 5 && (
              <section>
                {btn("expense")}
                <h2>{money(sum(expenses))}</h2>
                {expenses.map((x) => (
                  <div className="row" key={x.id}>
                    {x.day} · {x.category} · {x.description} ·{" "}
                    {staff(x.employee)} <b>{money(x.amount)}</b>
                    {x.attached && (
                      <button
                        onClick={async () => {
                          H(await call("receipt", { id: x.id }));
                          open("image");
                        }}
                      >
                        Receipt
                      </button>
                    )}
                  </div>
                ))}
              </section>
            )}
          </>
        )}
      </main>
      {op && (
        <dialog
          aria-label={actionTitle || op}
          className="shade"
          onCancel={(e) => {
            e.preventDefault();
            if (!busy) open("");
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape" && !busy) open("");
          }}
        >
          <article
            key={op}
            className={op === "documents" ? "documentPanel" : undefined}
            onChange={(e) => {
              const form = (e.target as HTMLElement).closest("form");
              if (form) saveDraft(form);
            }}
          >
            {/* The page behind an open panel is out of reach, so repeat it here. */}
            <ConnectionNotice since={staleSince} retry={reload} />
            <button
              className="close"
              aria-label="Close"
              disabled={busy}
              onClick={() => open("")}
            >
              <X />
            </button>
            <h2>
              {actionTitle ||
                (
                  {
                    space: "Space " + space,
                    stay: "Stay #" + id,
                    customerHistory: "Customer change log",
                    combinedInvoice: "Combined invoice",
                    mergeCustomers: "Merge customers",
                    addToCompany: "Add to company",
                    history: "Change log",
                    documents:
                      r?.state === "cancelled"
                        ? "Cancellation letter"
                        : "Invoices & receipts",
                    person: c?.name,
                    group: "Group reservation",
                    adjust: "Receipt #" + original,
                    image: "Receipt",
                  } as Record<string, string>
                )[op]}
            </h2>
            {op === "space" && (
              <>
                <p>
                  {labels[status(s)]} {s.blocked}
                </p>
                {assigned.length > 0 && rows(assigned)}
                {current && !s.blocked && (
                  <div
                    className="quickActions"
                    role="group"
                    aria-label={"Actions for " + confirmationNumber(current.id)}
                  >
                    {assigned.length > 1 && (
                      <small>
                        For{" "}
                        {
                          bookingNames(customer(current.customer), current)
                            .label
                        }{" "}
                        · {confirmationNumber(current.id)}
                      </small>
                    )}
                    {quick(current).map((k, i) => (
                      <button
                        key={k}
                        className={i === 0 ? "primary" : undefined}
                        onClick={() => {
                          I(current.id);
                          C(current.customer);
                          open(k);
                        }}
                      >
                        {names[k]}
                      </button>
                    ))}
                  </div>
                )}
                <button onClick={() => report({ space: s.id })}>
                  Report issue
                </button>
                {s.blocked && reservedLater && (
                  <p>
                    Reserved from {reservedLater}. Reopen this space before then
                    so the driver can check in.
                  </p>
                )}
                {s.blocked ? (
                  s.repair ? (
                    <button onClick={() => report({ id: s.repair })}>
                      Review repair #{s.repair}
                    </button>
                  ) : (
                    btn("unblock")
                  )
                ) : (
                  <>
                    {assigned.length ? (
                      <>
                        <p>
                          Open the stay above for all actions. To book different
                          dates, open Availability in the navigation panel.
                        </p>
                        {reservedLater && btn("block")}
                      </>
                    ) : (
                      <>
                        {btn("walk")}
                        {supervisor && btn("priorWalk")}
                        {btn("reserve")}
                        {btn("block")}
                      </>
                    )}
                  </>
                )}
              </>
            )}
            {op === "image" && (
              <img src={receipt} alt="Expense receipt" width="100%" />
            )}
            {op === "adjust" && (
              <>
                <ReceiptSummary d={d} id={original} />
                {canAdjust(d, original) && (
                  <>
                    {btn("refund")}
                    {btn("correction")}
                  </>
                )}
              </>
            )}
            {op === "combinedInvoice" && supervisor && c && (
              <CombinedInvoice
                key={c.id}
                d={d}
                payer={c}
                reload={reload}
                back={() => person(cid)}
              />
            )}
            {op === "documents" && (
              <Documents
                d={d}
                customerId={r?.customer || cid}
                initial={r}
                initialMonth={invoiceMonth}
                grouped={groupDocuments}
                setGrouped={setGroupDocuments}
                back={() => open(r ? "stay" : "person")}
              />
            )}
            {op === "group" && (
              <GroupBooking
                d={d}
                company={c}
                reload={reload}
                show={show}
                documents={groupDocumentsFor}
                back={() => person(cid)}
              />
            )}
            {op === "person" && (
              <>
                <p>
                  {c.company ? "Company" : "Individual"} · {c.phone} {c.email}{" "}
                  {c.notes}
                </p>
                <div className="accountBar">
                  {btn("editProfile")}{" "}
                  {supervisor && (
                    <>
                      <button onClick={() => open("mergeCustomers")}>
                        Merge duplicate
                      </button>
                      <button onClick={() => open("addToCompany")}>
                        {c.company
                          ? "Add existing individual"
                          : "Add to company"}
                      </button>
                    </>
                  )}
                  <button onClick={() => open("customerHistory")}>
                    Change log
                  </button>
                </div>
                <AccountSummary d={d} person={c} />
                <div className="accountBar">
                  <button
                    className="primary"
                    onClick={() => {
                      setContractPlan(undefined);
                      setWaiting(undefined);
                      setBookFor(cid);
                      P(7);
                      Q("");
                      open("");
                    }}
                  >
                    New stay
                  </button>
                  {c.company && (
                    <button onClick={() => open("group")}>
                      Group reservation
                    </button>
                  )}
                  {supervisor && (
                    <button onClick={() => open("combinedInvoice")}>
                      Combined invoice
                    </button>
                  )}
                  <button onClick={() => open("documents")}>
                    Invoices & receipts
                  </button>
                </div>
                {!c.company &&
                  d.contacts
                    .filter((x) => x.person_id === c.id)
                    .map((x) => (
                      <div className="accountBar" key={x.id}>
                        <button onClick={() => person(x.customer)}>
                          {customer(x.customer).name}
                        </button>
                        {x.authorized ? "Authorized driver" : "Company contact"}
                      </div>
                    ))}
                <DriverList
                  company={c}
                  d={d}
                  change={(contact, action) => {
                    setContactId(contact);
                    open(action);
                  }}
                />
                {btn("contact")}
                <h3>Vehicles</h3>
                {d.vehicles
                  .filter((v) => v.customer === cid)
                  .map((v) => (
                    <p key={v.id}>
                      {v.plate} {v.trailer} {v.unit} {v.notes}
                      <button
                        onClick={() => {
                          V(v.id);
                          open("editVehicle");
                        }}
                      >
                        Edit vehicle
                      </button>
                    </p>
                  ))}
                {btn("vehicle")}
                <AccountStays d={d} id={cid} rows={rows} />
              </>
            )}
            {supervisor &&
              c &&
              (op === "mergeCustomers" || op === "addToCompany") && (
                <CustomerTools
                  key={cid}
                  current={c}
                  d={d}
                  company={op === "addToCompany"}
                  busy={busy}
                  lock={B}
                  back={() => person(cid)}
                  done={async (n) => {
                    open("");
                    Q("");
                    await reload();
                    person(n);
                  }}
                />
              )}
            {op === "customerHistory" && c && (
              <ChangeLog d={d} customer={cid} back={() => person(cid)} />
            )}
            {op === "history" && r && (
              <ChangeLog d={d} stay={r} back={() => open("stay")} />
            )}
            {op === "stay" && r && (
              <>
                <p>
                  Confirmation{" "}
                  <strong className="confirmationNumber">
                    {confirmationNumber(r.id)}
                    {d.reportScope?.stays.includes(r.id) &&
                      " · Test (excluded from reports)"}
                  </strong>
                </p>
                <b>
                  Space {r.space} ·{" "}
                  {r.no_show
                    ? "No-show"
                    : r.lease_type
                      ? r.state === "closed"
                        ? "Lease ended"
                        : "Leased"
                      : r.state}
                </b>
                <p>
                  <button onClick={() => person(r.customer)}>
                    {customer(r.customer).name}
                  </button>{" "}
                  {customer(r.customer).phone}{" "}
                  <button
                    type="button"
                    onClick={() => editCustomer(r.customer)}
                  >
                    Edit customer
                  </button>
                  {r.booking_name && (
                    <small>Reservation name · {r.booking_name}</small>
                  )}
                  {r.company_name && <small>Company · {r.company_name}</small>}
                  {r.driver && (
                    <small>
                      Driver at check-in{" "}
                      {d.contacts.find((a) => a.id === r.driver)?.name}
                    </small>
                  )}
                </p>
                {r.group_id && (
                  <div className="accountBar">
                    Other group stays{" "}
                    {d.rentals
                      .filter(
                        (x) =>
                          x.id !== r.id &&
                          x.customer === r.customer &&
                          x.group_id === r.group_id,
                      )
                      .map((x) => (
                        <button key={x.id} onClick={() => show(x)}>
                          #{x.space} · {confirmationNumber(x.id)}
                        </button>
                      ))}
                    {r.state !== "cancelled" && (
                      <button onClick={() => groupDocumentsFor(r)}>
                        Group invoice and link
                      </button>
                    )}
                  </div>
                )}
                <p>
                  {vehicle(r.vehicle)?.plate} {vehicle(r.vehicle)?.trailer}{" "}
                  {vehicle(r.vehicle)?.unit} {r.notes}
                </p>
                <p>
                  Arrival {calendarDate(day(r.checked_in || r.arrival))}
                  <br />
                  {r.lease_type ? "Lease through" : "Expected out"}{" "}
                  {calendarDate(outDate(r))}{" "}
                  {r.state === "active" && late(r) && "· Late"}
                  {r.checked_out && (
                    <>
                      <br />
                      {r.lease_type ? "Released" : "Left"}{" "}
                      {calendarDate(day(r.checked_out))}
                    </>
                  )}
                  {r.cancelled_at && (
                    <>
                      <br />
                      Cancelled {calendarDate(day(r.cancelled_at))}
                    </>
                  )}
                </p>
                <h3>Reservation folio</h3>
                <div className="folioSummary">
                  {" "}
                  <p>
                    Agreed {r.price == null ? "pending" : money(r.price)} ·{" "}
                    {r.months?.length
                      ? "Per invoice"
                      : r.terms === "advance"
                        ? "In advance"
                        : "Due at departure"}
                  </p>
                  {chargeTotal(r) > cardFeeTotal(r) && (
                    <p>
                      Extra charges {money(chargeTotal(r) - cardFeeTotal(r))}
                    </p>
                  )}
                  {cardFeeTotal(r) > 0 && (
                    <p>Card processing fee {money(cardFeeTotal(r))}</p>
                  )}
                  <p>
                    Received {money(paid(r))}
                    <small>Net of refunds and corrections</small>
                  </p>
                  <b>
                    {r.state === "cancelled"
                      ? paid(r)
                        ? "Review retained payments"
                        : "No balance due"
                      : r.price == null
                        ? "Price pending"
                        : "Balance " + money(balance(r))}
                  </b>
                </div>
                <ChargePanel
                  key={"charges-" + r.id}
                  r={r}
                  d={d}
                  reload={reload}
                />
                <DiscountPanel key={r.id} r={r} d={d} reload={reload} />
                <ExtraDays r={r} />
                {contract(r) && r.state !== "cancelled" ? (
                  <ContractSummary
                    d={d}
                    r={r}
                    open={open}
                    invoice={(i) => {
                      open("documents");
                      setInvoiceMonth(i);
                    }}
                  />
                ) : (
                  rateLine(r) && <p>{rateLine(r)}</p>
                )}
                <button onClick={() => open("history")}>Change log</button>
                {page !== 12 && (
                  <button
                    onClick={() => report({ space: r.space, rental: r.id })}
                  >
                    Report incident
                  </button>
                )}
                {r.cancelled_at && (
                  <button className="primary" onClick={() => open("documents")}>
                    Cancellation letter
                  </button>
                )}
                {r.state !== "cancelled" && (
                  <button onClick={() => open("documents")}>
                    Invoices & receipts
                  </button>
                )}
                {r.state !== "cancelled" &&
                  (r.price == null || balance(r) > 0) &&
                  btn("payment")}
                {r.state === "active" &&
                  (r.price == null ? btn("price") : btn("checkout"))}
                {r.undo_checkin && btn("undoCheckin")}
                {supervisor &&
                  r.state === "active" &&
                  !!r.checked_in &&
                  r.price != null &&
                  !r.lease_type &&
                  !r.monthly_start &&
                  r.rate_plan !== "monthly" &&
                  btn("backdate")}
                {supervisor && !r.lease_type && r.state === "closed" && (
                  <button type="button" onClick={() => open("cancel")}>
                    Cancel closed stay
                  </button>
                )}{" "}
                {!r.lease_type && r.state === "reserved" && (
                  <>
                    {btn("checkin")}
                    {btn("cancel")}
                    {day(r.arrival) <= day(new Date()) && btn("noShow")}
                  </>
                )}
                {r.lease_type && r.state === "reserved" && btn("endLease")}
                {!r.lease_type && live.includes(r) && (
                  <>
                    {!r.months?.length && btn("reschedule")}
                    {btn("details")}
                    {btn("move")}
                  </>
                )}
                {paymentsList(d.payments.filter((a) => a.rental === id))}
              </>
            )}
            {op === "reschedule" && r && (
              <EditDates
                stay={r}
                d={d}
                busy={busy}
                error={err}
                save={save}
                back={() => open("stay")}
              />
            )}
            {op === "undoCheckin" && r && !showForm && (
              <>
                <p role="status">
                  {r.undo_checkin?.blocked ||
                    "This check-in can no longer be undone."}
                </p>
                <button type="button" onClick={() => open("stay")}>
                  Back to stay
                </button>
              </>
            )}
            {restored && (
              <p role="status" className="restoredNotice">
                Restored what you entered earlier.
                <button type="button" onClick={startOver}>
                  Start over
                </button>
              </p>
            )}
            {showForm && (
              <form
                key={formKey}
                onSubmit={save}
                onChange={(e) => {
                  if (booking || op === "customer" || op === "vehicle")
                    setInput(
                      Object.fromEntries(
                        new FormData(e.currentTarget),
                      ) as Record<string, string>,
                    );
                  if (err) E("");
                }}
              >
                <p>* Required · Eastern time</p>
                {op === "details" && r && <ReservationFields stay={r} d={d} />}
                {(op === "editProfile" || op === "editVehicle") && (
                  <ProfileFields
                    person={c}
                    vehicle={op === "editVehicle" ? vehicle(vid) : undefined}
                  />
                )}
                {booking && (
                  <label>
                    Space {space} · Customer
                    <select
                      value={cid}
                      onChange={(e) => {
                        C(+e.target.value);
                        setNewCompany(false);
                        V(0);
                      }}
                    >
                      <option value={0}>New customer</option>
                      {d.customers.map((x) => (
                        <option value={x.id} key={x.id}>
                          {x.name} {x.phone}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {booking && cid > 0 && (
                  <ReservationNames
                    key={cid}
                    person={c}
                    initialName={waiting?.name}
                  />
                )}
                {((booking && !cid) ||
                  op === "customer" ||
                  op === "contact") && (
                  <>
                    {field(
                      "name",
                      "Name",
                      true,
                      "text",
                      booking ? waiting?.name : undefined,
                    )}
                    {booking &&
                      field(
                        "companyName",
                        newCompany ? "Company name" : "Company name (optional)",
                        newCompany,
                      )}
                    {field(
                      "phone",
                      "Phone",
                      false,
                      "tel",
                      booking ? waiting?.phone : undefined,
                    )}
                    {field("email", "Email", false, "email")}
                    {op !== "contact" && (
                      <>
                        <label>
                          <input
                            type="checkbox"
                            name="company"
                            onChange={(e) => setNewCompany(e.target.checked)}
                          />{" "}
                          {booking ? "Create a fleet account" : "Company"}
                        </label>
                        {booking && (
                          <small>
                            Fleet accounts require an authorized driver at
                            check-in.
                          </small>
                        )}
                        {field("billingAddress", "Billing address")}
                        {field("memo", "Customer notes")}
                      </>
                    )}
                  </>
                )}
                {op === "checkin" && r && customer(r.customer).company && (
                  <DriverPicker d={d} account={r.customer} />
                )}
                {walkIn && (cid ? c?.company : newCompany) && (
                  <DriverPicker key={cid} d={d} account={cid} />
                )}
                {(op === "authorize" || op === "revokeDriver") && (
                  <>
                    <strong>{c.name}</strong>
                    {contactId ? (
                      <p>{d.contacts.find((x) => x.id === contactId)?.name}</p>
                    ) : (
                      <>
                        {field("name", "Driver name", true)}
                        {field("phone", "Phone")}
                        {field("email", "Email", false, "email")}
                      </>
                    )}
                    <label>
                      <input type="checkbox" name="confirmed" required /> I
                      confirmed this change with the company.
                    </label>
                  </>
                )}
                {booking && cid > 0 && (
                  <label>
                    Vehicle
                    <select value={vid} onChange={(e) => V(+e.target.value)}>
                      <option value={0}>New or unknown</option>
                      {d.vehicles
                        .filter((v) => v.customer === cid)
                        .map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.plate} {v.trailer} {v.unit}
                          </option>
                        ))}
                    </select>
                  </label>
                )}
                {((booking && !vid) || op === "vehicle") && (
                  <>
                    {op === "vehicle" && (
                      <small>Enter at least one vehicle identifier.</small>
                    )}
                    {field(
                      "plate",
                      "Truck plate",
                      false,
                      "text",
                      booking ? waiting?.plate : undefined,
                    )}
                    {field("trailer", "Trailer plate")}
                    {field("unit", "Unit")}
                    {field("vehicleNotes", "Vehicle notes")}
                  </>
                )}
                {r && op === "move" && late(r) && (
                  <>
                    <input type="hidden" name="revision" value={r.revision} />
                    <RevisedDeparture stay={r} />
                  </>
                )}
                {(op === "reserve" || op === "walk" || op === "price") && (
                  <StayPrice
                    defaultPlan={
                      page === 7 && op === "reserve" ? contractPlan : undefined
                    }
                    op={op}
                    requested={requested}
                    stay={op === "price" ? r : undefined}
                  />
                )}
                {booking && <>{field("notes", "Stay notes")}</>}
                {op === "move" && (
                  <label>
                    New space *
                    <select name="space" required defaultValue="">
                      <option value="">Choose space</option>
                      {d.spaces
                        .filter((x) => x.id !== space && !x.blocked)
                        .map((x) => (
                          <option key={x.id} value={x.id}>
                            {x.id} · {labels[status(x)]}
                          </option>
                        ))}
                    </select>
                  </label>
                )}
                {op === "checkout" && r && (
                  <div>
                    <ExtraDays r={r} checkout />
                    <p>
                      Space {space} will reopen. Balance after checkout{" "}
                      <strong>
                        {money(
                          balance(r) +
                            (r.extra_days || 0) * (r.daily_rate || 0),
                        )}
                      </strong>
                      .
                    </p>
                  </div>
                )}
                {op === "block" && (
                  <p>
                    Nobody can book this space until you reopen it.
                    {reservedLater &&
                      ` It is reserved from ${reservedLater}, so reopen it before then.`}
                  </p>
                )}
                {[
                  "block",
                  "endLease",
                  "cancel",
                  "noShow",
                  "undoCheckin",
                ].includes(op) && field("reason", "Reason", true)}{" "}
                {op === "cancel" && r?.state === "closed" && (
                  <p>
                    This removes charges from reports. Payments remain on
                    record. No refund will be issued.
                  </p>
                )}
                {op === "payment" && r && <InvoicePayment d={d} r={r} />}
                {["refund", "correction"].includes(op) && (
                  <AdjustFields key={original} d={d} id={original} />
                )}
                {op === "expense" &&
                  field("amount", "Amount ($)", true, "number")}
                {op === "expense" && (
                  <>
                    {field("category", "Category", true)}
                    {field("description", "Description", true)}
                    {field("day", "Date", true, "date", day(new Date()))}
                    <label>
                      Receipt · JPEG or PNG up to 1 MB
                      <input
                        type="file"
                        accept="image/jpeg,image/png"
                        name="receipt"
                      />
                    </label>
                  </>
                )}
                {op === "layout" && (
                  <>
                    <p>Space {space} · position from top left</p>
                    {["x", "y", "angle"].map((k, i) => (
                      <label key={k}>
                        {
                          [
                            "Across (0.03–0.97)",
                            "Down (0.015–0.985)",
                            "Angle in degrees",
                          ][i]
                        }
                        <input
                          type="number"
                          required
                          name={k}
                          min={[0.03, 0.015, -180][i]}
                          max={[0.97, 0.985, 180][i]}
                          step={i === 2 ? 1 : 0.001}
                          defaultValue={Number([s.x, s.y, s.angle][i]).toFixed(
                            3,
                          )}
                        />
                      </label>
                    ))}
                  </>
                )}
                {op === "endLease" && r && (
                  <>
                    <input
                      type="hidden"
                      name="revision"
                      value={noShowRevision}
                    />
                    <p>
                      Release space {r.space} now for{" "}
                      {customer(r.customer).name}. The agreed {money(r.price)}{" "}
                      and all recorded payments stay on file. No automatic
                      credit or refund.
                    </p>
                    <label>
                      <input required type="checkbox" /> Confirm early release
                    </label>
                  </>
                )}
                {op === "undoCheckin" && r && (
                  <>
                    <input
                      type="hidden"
                      name="revision"
                      value={noShowRevision}
                    />
                    <p>
                      <strong>
                        Space {r.space} · {customer(r.customer).name}
                      </strong>
                      <br />
                      {confirmationNumber(r.id)}
                      <br />
                      Checked in {time(r.checked_in)} ET
                    </p>
                    <p>
                      {r.undo_checkin?.from === "walk"
                        ? "This walk-in has no reservation to return to. The stay will be cancelled and space " +
                          r.space +
                          " will reopen."
                        : "The stay goes back to Reserved" +
                          (r.undo_checkin?.arrival
                            ? " with its original arrival of " +
                              calendarDate(day(r.undo_checkin.arrival))
                            : "") +
                          ". Space " +
                          r.space +
                          ", the price and payments stay the same."}
                    </p>
                    <label className="confirmUndo">
                      <input
                        required
                        type="checkbox"
                        name="confirmUndo"
                        value="yes"
                      />{" "}
                      Confirm this check-in was a mistake
                    </label>
                  </>
                )}
                {op === "noShow" && r && (
                  <>
                    <input
                      type="hidden"
                      name="revision"
                      value={noShowRevision}
                    />
                    <p>
                      Release space {r.space} for {customer(r.customer).name} ·{" "}
                      {confirmationNumber(r.id)}. The reservation history stays
                      on file.{" "}
                      {paid(r) > 0 && (
                        <strong>
                          {money(paid(r))} remains recorded. No automatic
                          refund.
                        </strong>
                      )}
                    </p>
                  </>
                )}
                {booking && waiting && (
                  <p>
                    Saving this booking closes waiting request #{waiting.id} for{" "}
                    {waiting.name}.
                  </p>
                )}
                {(booking || op === "customer" || op === "vehicle") && (
                  <DuplicateWarning
                    d={d}
                    phone={
                      !cid
                        ? (input.phone ??
                          (booking ? waiting?.phone : undefined))
                        : undefined
                    }
                    plate={
                      !vid
                        ? (input.plate ??
                          (booking ? waiting?.plate : undefined))
                        : undefined
                    }
                    account={booking ? cid : 0}
                    vehicle={booking ? vid : 0}
                    waitId={waiting?.id}
                    arrival={
                      booking
                        ? (input.arrival ?? requested?.arrival ?? undefined)
                        : undefined
                    }
                    departure={
                      booking
                        ? (input.departure ?? requested?.departure)
                        : undefined
                    }
                    select={
                      booking
                        ? (account, truck) => {
                            C(account);
                            V(truck);
                            setNewCompany(false);
                          }
                        : undefined
                    }
                  />
                )}
                {err && op !== "priorWalk" && <p role="alert">{err}</p>}
                {op === "priorWalk" ? (
                  <PriorWalk
                    busy={busy}
                    saveDraft={saveDraft}
                    saveError={err}
                    savedRows={
                      filling.current?.filter(([key]) => key === "priorDay")
                        .length || 0
                    }
                  />
                ) : op === "backdate" ? (
                  supervisor &&
                  r && (
                    <BackdatedCheckout
                      r={r}
                      customer={customer(r.customer).name}
                      balance={balance(r)}
                      busy={busy}
                      lastReceipt={d.payments.reduce(
                        (last, p) =>
                          p.rental === r.id ? Math.max(last, p.id) : last,
                        0,
                      )}
                    />
                  )
                ) : op === "renew" && r ? (
                  <Renewal stay={r} d={d} />
                ) : (
                  <button disabled={busy} className="primary">
                    {busy
                      ? "Saving…"
                      : ["details", "editProfile", "editVehicle"].includes(op)
                        ? "Save changes"
                        : actionTitle}
                  </button>
                )}
                {op === "details" && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => open("stay")}
                  >
                    Back to stay
                  </button>
                )}
                {(op === "editProfile" || op === "editVehicle") && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => person(cid)}
                  >
                    Back to customer
                  </button>
                )}
              </form>
            )}
          </article>
        </dialog>
      )}
    </>
  );
}
