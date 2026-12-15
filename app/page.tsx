"use client";
import { useEffect, useState, FormEvent } from "react";
import {
  Truck,
  Map,
  Users,
  CalendarDays,
  CalendarSearch,
  ClipboardList,
  ChevronRight,
  Wallet,
  Receipt,
  Settings,
  ChartColumn,
  Search,
  X,
  RefreshCw,
} from "lucide-react";
import {
  call,
  client,
  demo,
  Data,
  Input,
  ledger,
  money,
  stamp,
  time,
  day,
  labels,
  sum,
  Rental,
  BookingWindow,
} from "./model";
import { Availability } from "./availability";
import { Lot } from "./lot";

const dailyRates = { standard: 30, credit: 31 };

function billableDays(start: number, end: number) {
  return Math.max(1, Math.ceil((end - start) / 86400000));
}

function StayPrice({
  op,
  requested,
  stay,
}: {
  op: string;
  requested?: BookingWindow;
  stay?: Rental;
}) {
  const [plan, setPlan] = useState("standard");
  const [arrival, setArrival] = useState(requested?.arrival || "");
  const [departure, setDeparture] = useState(requested?.departure || "");
  const now = Date.now();
  const start =
    op === "reserve"
      ? arrival
        ? Date.parse(stamp(arrival))
        : NaN
      : stay
        ? Date.parse(stay.checked_in)
        : now;
  const end = stay
    ? stay.departure
      ? Date.parse(stay.departure)
      : now
    : departure
      ? Date.parse(stamp(departure))
      : NaN;
  const rate = plan === "credit" ? dailyRates.credit : dailyRates.standard;
  const days = end > start ? billableDays(start, end) : 0;
  return (
    <>
      {op === "reserve" && (
        <label>
          Arrival *
          <input
            type="datetime-local"
            required
            name="arrival"
            value={arrival}
            onChange={(e) => setArrival(e.target.value)}
          />
        </label>
      )}
      {!stay && (
        <label>
          Expected departure {op === "reserve" ? "*" : ""}
          <input
            type="datetime-local"
            name="departure"
            required={
              op === "reserve" || plan === "standard" || plan === "credit"
            }
            value={departure}
            onChange={(e) => setDeparture(e.target.value)}
          />
        </label>
      )}
      <fieldset className="stayPrice">
        <legend>Parking rate</legend>
        <label>
          Rate plan
          <select value={plan} onChange={(e) => setPlan(e.target.value)}>
            <option value="standard">
              Daily · Cash or Zelle · ${dailyRates.standard}
            </option>
            <option value="credit">
              Daily · Credit card · ${dailyRates.credit}
            </option>
            <option value="monthly">Monthly · Custom rate</option>
            {op === "walk" && <option value="pending">Set price later</option>}
          </select>
        </label>
        {plan !== "pending" && (
          <input type="hidden" name="ratePlan" value={plan} />
        )}
        {plan === "pending" ? (
          <small>Set the agreed price before checkout.</small>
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
            <small>One monthly charge. No automatic renewal.</small>
          </>
        ) : (
          <>
            {days > 0 ? (
              <>
                <output aria-live="polite">
                  {days} {days === 1 ? "day" : "days"} × {money(rate)}{" "}
                  <strong>{money(days * rate)}</strong>
                </output>
                <input type="hidden" name="price" value={days * rate} />
              </>
            ) : (
              <small>
                Enter the stay dates to see the total. For an open-ended
                walk-in, choose Set price later.
              </small>
            )}
            <small>
              {stay && !stay.departure ? "Through now. " : ""}Each started
              24-hour period counts as one day.
            </small>
          </>
        )}
      </fieldset>
    </>
  );
}

function RevisedDeparture({ stay }: { stay: Rental }) {
  const [value, setValue] = useState("");
  const days =
    value && stay.rate_start && stay.daily_rate
      ? Math.max(
          stay.billed_days || 1,
          billableDays(Date.parse(stay.rate_start), Date.parse(stamp(value))),
        )
      : 0;
  return (
    <>
      <label>
        Expected departure *
        <input
          type="datetime-local"
          name="departure"
          required
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
      </label>
      {days > 0 && stay.daily_rate && (
        <output aria-live="polite">
          Updated total for {days} {days === 1 ? "day" : "days"} ·{" "}
          {money(days * stay.daily_rate)}
        </output>
      )}
    </>
  );
}

function rateLine(r: Rental) {
  return r.rate_plan === "monthly"
    ? "Custom monthly rate"
    : r.daily_rate && r.billed_days
      ? `${r.billed_days} × ${money(r.daily_rate)} daily · ${r.rate_plan === "credit" ? "Credit card" : "Cash or Zelle"}`
      : "";
}

function PrintStay({ d, r }: { d: Data; r: Rental }) {
  const { customer, vehicle, paid, balance } = ledger(d);
  const truck = vehicle(r.vehicle);
  const receipts = d.payments
    .filter((p) => p.rental === r.id)
    .sort((a, b) => a.id - b.id);
  const title =
    r.state === "reserved"
      ? "Reservation confirmation"
      : receipts.length
        ? "Payment receipt"
        : "Booking confirmation";
  const [blocked, setBlocked] = useState(false);
  function print() {
    const win = window.open("", "_blank");
    if (!win) {
      setBlocked(true);
      return;
    }
    win.opener = null;
    const doc = win.document;
    doc.title = "GT Truck Parking · " + title + " #" + r.id;
    const style = doc.createElement("style");
    style.textContent = `body{font:16px/1.5 Arial,sans-serif;color:#162d37;max-width:650px;margin:40px auto;padding:0 16px}h1{font-size:24px;border-bottom:3px solid;padding-bottom:12px}p{display:flex;justify-content:space-between;gap:20px;margin:8px 0;break-inside:avoid}b{text-align:right;overflow-wrap:anywhere}h2{font-size:18px;border-top:1px solid #aab8be;padding-top:12px}button{padding:12px 20px;float:right}@media print{button{display:none}body{margin:0 auto}}`;
    doc.head.append(style);
    function line(tag: string, label: string, value?: string) {
      const el = doc.createElement(tag);
      el.textContent = label;
      if (value !== undefined) {
        const b = doc.createElement("b");
        b.textContent = value;
        el.append(b);
      }
      doc.body.append(el);
      return el;
    }
    line("button", "Print").onclick = () => win!.print();
    line("strong", "GT Truck Parking");
    line("div", "Pompano Beach, Florida · Eastern time");
    line("h1", title + " #" + r.id);
    line("p", "Customer", customer(r.customer).name);
    line("p", "Space", r.space ? "#" + r.space : "Unassigned");
    if (truck?.plate) line("p", "Truck plate", truck.plate);
    if (truck?.trailer) line("p", "Trailer", truck.trailer);
    if (truck?.unit) line("p", "Unit", truck.unit);
    line("p", "Arrival", time(r.checked_in || r.arrival));
    line(
      "p",
      r.checked_out ? "Checked out" : "Expected departure",
      time(r.checked_out || r.departure),
    );
    line("h2", "Parking charges");
    if (rateLine(r)) line("p", "Rate", rateLine(r));
    if (r.daily_rate) {
      if (!receipts.length)
        line(
          "div",
          `Daily rates · Cash or Zelle ${money(dailyRates.standard)} · Credit card ${money(dailyRates.credit)}`,
        );
      line("div", "Each started 24-hour period counts as one day.");
    }
    line("p", "Agreed total", r.price == null ? "Pending" : money(r.price));
    line(
      "h2",
      receipts.length ? "Payment receipt details" : "No payment recorded",
    );
    for (const p of receipts)
      line(
        "p",
        `#${p.id} · ${time(p.created)} · ${p.method} · ${p.kind}`,
        money(p.amount),
      );
    line("p", "Net received", money(paid(r)));
    if (r.price != null)
      line(
        "p",
        balance(r) < 0 ? "Credit" : "Balance due",
        money(Math.abs(balance(r))),
      );
    line("small", "Printed " + time(new Date().toISOString()) + " ET");
    win.focus();
    win.print();
  }
  return (
    <>
      <button onClick={print}>Print {title.toLowerCase()}</button>
      {blocked && <p role="alert">Allow pop-ups to print the stay.</p>}
    </>
  );
}

const pages = [
  "Parking map",
  "Dashboard",
  "Customers",
  "Stays",
  "Payments",
  "Expenses",
  "Settings",
  "Availability",
  "Front desk",
];
const icons = [
  Map,
  ChartColumn,
  Users,
  CalendarDays,
  Wallet,
  Receipt,
  Settings,
  CalendarSearch,
  ClipboardList,
];

function FrontDesk({
  d,
  show,
  book,
  filter,
}: {
  d: Data;
  show: (r: Rental) => void;
  book: () => void;
  filter: (r: Rental) => boolean;
}) {
  const [queue, setQueue] = useState(0);
  const { live, active, customer, vehicle, balance } = ledger(d);
  const now = new Date(),
    today = day(now);
  const queues = [
    {
      name: "Arrivals",
      empty: "No outstanding arrivals through today.",
      items: live.filter(
        (r) => r.state === "reserved" && day(r.arrival) <= today,
      ),
    },
    {
      name: "Departures",
      empty: "No more departures scheduled today.",
      items: active.filter(
        (r) =>
          r.departure &&
          day(r.departure) === today &&
          Date.parse(r.departure) > now.getTime(),
      ),
    },
    {
      name: "Overdue",
      empty: "No trucks past their departure time.",
      items: active.filter(
        (r) => r.departure && Date.parse(r.departure) <= now.getTime(),
      ),
    },
  ];
  const eventTime = (r: Rental) => (queue === 0 ? r.arrival : r.departure);
  const current = queues[queue];
  const items = current.items
    .filter(filter)
    .sort((a, b) => Date.parse(eventTime(a)) - Date.parse(eventTime(b)));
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
        {queues.map(({ name, items }, i) => (
          <button
            key={name}
            aria-pressed={queue === i}
            onClick={() => setQueue(i)}
          >
            {name}
            <b>{items.filter(filter).length}</b>
          </button>
        ))}
      </div>
      <div role="status">
        {!items.length && (
          <p>{current.items.length ? "No matching stays." : current.empty}</p>
        )}
      </div>
      {items.map((r) => {
        const truck = vehicle(r.vehicle);
        const late =
          queue === 2 || (queue === 0 && Date.parse(r.arrival) < now.getTime());
        const due = balance(r);
        return (
          <button className="deskRow" key={r.id} onClick={() => show(r)}>
            <strong>{r.space ? "#" + r.space : "Unassigned"}</strong>
            <span>
              {customer(r.customer).name}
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
            <span className={late ? "deskLate" : ""}>
              {queue === 0
                ? late
                  ? "Late arrival"
                  : "Expected arrival"
                : late
                  ? "Overdue"
                  : "Due out"}
              <small>{time(eventTime(r))}</small>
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
    </section>
  );
}
const names: Record<string, string> = {
  price: "Set agreed price",
  reserve: "Reserve space",
  walk: "Walk-in check-in",
  checkin: "Check in",
  checkout: "Check out",
  cancel: "Cancel reservation",
  extend: "Extend stay",
  move: "Move vehicle",
  block: "Block space",
  unblock: "Reopen space",
  layout: "Save position",
  employee: "Set employee access",
  expense: "Record expense",
  customer: "Add customer",
  vehicle: "Add vehicle",
  contact: "Add contact",
  payment: "Record payment",
  refund: "Record refund",
  correction: "Reverse payment amount",
};
export default function Page() {
  const [d, D] = useState<Data>(),
    [error, E] = useState(""),
    [ready, R] = useState(false);
  async function load() {
    try {
      if (demo || (client && (await client.auth.getSession()).data.session)) {
        D(await call("read"));
        E("");
      }
    } catch (e) {
      E((e as Error).message);
      D(undefined);
    } finally {
      R(true);
    }
  }
  useEffect(() => {
    load();
    const t = setInterval(load, 30000);
    return () => clearInterval(t);
  }, []);
  if (!d)
    return (
      <main className="login">
        <Truck size={44} />
        <h1>GT Truck Parking</h1>
        {!ready ? (
          "Opening lot…"
        ) : client ? (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const { error } = await client!.auth.signInWithPassword({
                email: String(f.get("email")),
                password: String(f.get("password")),
              });
              if (error) E(error.message);
              else load();
            }}
          >
            <label>
              Employee email
              <input type="email" name="email" required />
            </label>
            <label>
              Password
              <input type="password" name="password" required />
            </label>
            <button className="primary">Sign in</button>
          </form>
        ) : demo ? (
          "Demo unavailable"
        ) : (
          "Configure Supabase to sign in."
        )}
        <p role="alert">{error}</p>
      </main>
    );
  return <Office d={d} reload={load} />;
}
function Office({ d, reload }: { d: Data; reload: () => Promise<void> }) {
  useEffect(() => {
    const dialog = document.querySelector("dialog");
    if (dialog && !dialog.open) dialog.showModal();
  });
  const [requested, setRequested] = useState<BookingWindow>();
  const [page, P] = useState(0),
    [op, O] = useState(""),
    [id, I] = useState(0),
    [space, S] = useState(0),
    [cid, C] = useState(0),
    [vid, V] = useState(0),
    [original, A] = useState(0),
    [q, Q] = useState(""),
    [err, E] = useState(""),
    [busy, B] = useState(false),
    [receipt, H] = useState(""),
    [from, F] = useState(day(new Date()).slice(0, 8) + "01"),
    [to, T] = useState(day(new Date()));
  const { customer, vehicle, paid, balance, status, active, live, late, fits } =
    ledger(d);
  const me = d.employees.find((e) => e.id === d.me)!,
    admin = me.role === "admin";
  const r = d.rentals.find((r) => r.id === id),
    s = d.spaces[space - 1],
    c = customer(cid);
  const staff = (id: string) => d.employees.find((e) => e.id === id)?.name;
  function open(action: string) {
    E("");
    O(action);
  }
  function choose(n: number, dates?: BookingWindow) {
    setRequested(dates);
    S(n);
    I(0);
    C(0);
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
  function show(r: Rental) {
    I(r.id);
    S(r.space);
    C(r.customer);
    open("stay");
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
          p[k] = ["arrival", "departure"].includes(k) ? stamp(v) : v.trim();
      if (p.ratePlan && !p.price)
        throw Error("Check the arrival and departure times.");
      const file = data.get("receipt");
      if (file instanceof File && file.size) {
        if (
          file.size > 1000000 ||
          !["image/png", "image/jpeg"].includes(file.type)
        )
          throw Error("Use a PNG or JPEG up to 1 MB.");
        p.receipt = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = reject;
          reader.readAsDataURL(file);
        });
      }
      if (["reserve", "walk", "layout", "block", "unblock"].includes(op))
        p.space = space;
      if (["reserve", "walk", "vehicle", "contact"].includes(op) && cid)
        p.customer = cid;
      if (["reserve", "walk"].includes(op) && vid) p.vehicle = vid;
      if (
        [
          "move",
          "checkin",
          "checkout",
          "cancel",
          "extend",
          "price",
          "payment",
        ].includes(op)
      )
        p.rental = id;
      if (["refund", "correction"].includes(op)) p.original = original;
      if (["walk", "reserve", "move", "extend", "checkin"].includes(op)) {
        const now = Date.now(),
          immediate =
            op === "walk" || op === "checkin" || r?.state === "active";
        const start = immediate
            ? now
            : Date.parse(String(p.arrival || r?.arrival)),
          end =
            p.departure || r?.departure
              ? Date.parse(String(p.departure || r?.departure))
              : Infinity;
        if (!(end > start) || (!immediate && start < now))
          throw Error("Choose a future departure after arrival.");
        if (!fits(Number(p.space || space), start, end, id, immediate))
          throw Error("This space is already assigned for that time.");
      }
      const result = await call(op, p);
      await reload();
      if (result.rental) {
        I(result.rental);
        S(Number(p.space || space));
        open("stay");
      } else open("");
    } catch (e) {
      E((e as Error).message);
      if (booking) await reload();
    } finally {
      B(false);
    }
  }
  const normalize = (v: string) => v.toLowerCase().replace(/[\s()-]/g, "");
  const matches = (n: number) =>
    normalize(
      [
        customer(n).name,
        customer(n).phone,
        ...d.vehicles
          .filter((v) => v.customer === n)
          .flatMap((v) => [v.plate, v.unit, v.trailer]),
        ...d.contacts
          .filter((v) => v.customer === n)
          .flatMap((v) => [v.name, v.phone]),
      ].join(" "),
    ).includes(normalize(q));
  const rows = (list: Rental[]) =>
    list.length ? (
      list.map((a) => (
        <button key={a.id} className="row" onClick={() => show(a)}>
          <b>#{a.space}</b>
          <span>
            {customer(a.customer).name}
            <small>
              {a.state} · {vehicle(a.vehicle)?.plate} <br /> Arrival{" "}
              {time(a.checked_in || a.arrival)}
              <br /> Expected out {time(a.departure)}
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
  const payments = d.payments.filter((p) => range(day(p.created))),
    expenses = d.expenses.filter((x) => range(x.day));
  const assigned = live
    .filter((a) => a.space === space)
    .sort((a, b) => Date.parse(a.arrival) - Date.parse(b.arrival));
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
        <div className="row" key={a.id}>
          <button onClick={() => show(b)}>
            #{b.space} {customer(b.customer).name}
          </button>
          <span>
            {a.method} · {a.kind} #{a.id}{" "}
            {a.original ? "against #" + a.original : ""}
            <small>
              {time(a.created)} · {staff(a.employee)} {a.note}
            </small>
          </span>
          <b>{money(a.amount)}</b>
          {admin && a.amount > 0 && (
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
  const booking = op === "walk" || op === "reserve";
  const periodStart = from ? Date.parse(stamp(from + "T00:00")) : 0;
  const periodEnd = to
    ? Math.min(Date.now(), Date.parse(stamp(to + "T23:59:59")))
    : 0;
  const occupiedHours =
    d.rentals.reduce(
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
      <header>
        <strong>
          <em>GT</em> Truck Parking
        </strong>
        <span className="grow" />
        {demo && <mark>Fictional demo</mark>}
        <span>{me.name}</span>
        <button aria-label="Refresh" onClick={reload}>
          <RefreshCw size={16} />
        </button>
        {client && (
          <button
            onClick={async () => {
              await client!.auth.signOut();
              location.reload();
            }}
          >
            Sign out
          </button>
        )}
      </header>
      <nav>
        {[0, 7, 8, 1, 2, 3, 4, 5, 6].map((i) => {
          const name = pages[i];
          const Icon = icons[i];
          return (
            (i !== 6 || admin) && (
              <button
                key={name}
                title={name}
                aria-label={name}
                aria-current={i === page ? "page" : undefined}
                className={i === page ? "chosen" : ""}
                onClick={() => {
                  P(i);
                  Q("");
                }}
              >
                <Icon size={18} />
                {name}
              </button>
            )
          );
        })}
      </nav>
      <main>
        <div className="heading">
          <h1>{pages[page]}</h1>
          {page !== 7 && (
            <div className="search">
              <Search size={18} />
              <input
                aria-label="Find a space or customer"
                type="search"
                placeholder="Space, name, phone or plate"
                value={q}
                onChange={(e) => Q(e.target.value)}
              />
            </div>
          )}
        </div>
        {page === 8 ? (
          <FrontDesk
            d={d}
            show={show}
            book={() => {
              Q("");
              P(7);
            }}
            filter={(r) => !q || matches(r.customer) || r.space === Number(q)}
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
              d.rentals.filter(
                (a) => matches(a.customer) || a.space === Number(q),
              ),
            )}
          </section>
        ) : (
          <>
            {(page === 0 || page === 6) && (
              <Lot d={d} editing={page === 6} select={(x) => choose(x.id)} />
            )}
            {page === 7 && (
              <Availability d={d} refresh={reload} reserve={choose} />
            )}
            {page === 6 && (
              <section>
                <h2>Employee access</h2>
                {d.employees.map((e) => (
                  <p key={e.id}>
                    {e.name} · {e.role} · {e.id}
                  </p>
                ))}
                {btn("employee")}
              </section>
            )}
            {[4, 5].includes(page) && dates}
            {page === 1 && (
              <div className="report">
                <section className="currentLot">
                  <div>
                    <h2>Lot now</h2>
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
                          {["Cash", "Zelle", "Square"].map((m) => (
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
                          <button onClick={() => P(4)}>Payment history</button>
                          <button onClick={() => P(5)}>Expenses</button>
                        </div>
                      </section>
                      <section>
                        <h2>Outstanding balance</h2>
                        <strong>
                          {money(
                            sum(
                              d.rentals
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
                        const group = active
                          .filter(
                            (a) =>
                              a.departure &&
                              range(day(a.departure)) &&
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
                                    {customer(a.customer).name}
                                    <small>
                                      {time(a.departure)}{" "}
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
            {page === 2 && (
              <section>
                <button
                  className="primary"
                  onClick={() => {
                    C(0);
                    V(0);
                    open("customer");
                  }}
                >
                  Add customer
                </button>
                {d.customers.map((x) => (
                  <button
                    key={x.id}
                    className="row"
                    onClick={() => person(x.id)}
                  >
                    {x.name} {x.phone}
                  </button>
                ))}
              </section>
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
            {page === 4 && (
              <section>
                <h2>Net receipts {money(sum(payments))}</h2>
                {paymentsList(payments)}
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
          aria-label={names[op] || op}
          className="shade"
          onCancel={(e) => {
            e.preventDefault();
            if (!busy) open("");
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape" && !busy) open("");
          }}
        >
          <article key={op}>
            <button
              className="close"
              aria-label="Close"
              disabled={busy}
              onClick={() => open("")}
            >
              <X />
            </button>
            <h2>
              {names[op] ||
                (
                  {
                    space: "Space " + space,
                    stay: "Stay #" + id,
                    person: c?.name,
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
                {s.blocked ? (
                  btn("unblock")
                ) : (
                  <>
                    {assigned.length ? (
                      <p>
                        Open the stay above to manage it. To book different
                        dates, open Availability in the navigation panel.
                      </p>
                    ) : (
                      <>
                        {btn("walk")}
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
                {btn("refund")}
                {btn("correction")}
              </>
            )}
            {op === "person" && (
              <>
                <p>
                  {c.company ? "Company" : "Individual"} · {c.phone} {c.email}{" "}
                  {c.notes}
                </p>
                <h3>Contacts</h3>
                {d.contacts
                  .filter((x) => x.customer === cid)
                  .map((x) => (
                    <p key={x.id}>
                      {x.name} {x.phone} {x.email}
                    </p>
                  ))}
                {btn("contact")}
                <h3>Vehicles</h3>
                {d.vehicles
                  .filter((v) => v.customer === cid)
                  .map((v) => (
                    <p key={v.id}>
                      {v.plate} {v.trailer} {v.unit} {v.notes}
                    </p>
                  ))}
                {btn("vehicle")}
                <h3>Rental history</h3>
                {rows(d.rentals.filter((a) => a.customer === cid))}
              </>
            )}
            {op === "stay" && r && (
              <>
                <b>
                  Space {r.space} · {r.state}
                </b>
                <p>
                  <button onClick={() => person(r.customer)}>
                    {customer(r.customer).name}
                  </button>{" "}
                  {customer(r.customer).phone}
                </p>
                <p>
                  {vehicle(r.vehicle)?.plate} {vehicle(r.vehicle)?.trailer}{" "}
                  {vehicle(r.vehicle)?.unit} {r.notes}
                </p>
                <p>
                  Arrival {time(r.checked_in || r.arrival)}
                  <br />
                  Expected out {time(r.departure)}{" "}
                  {r.state === "active" && late(r) && "· Late"}
                  {r.checked_out && (
                    <>
                      <br />
                      Left {time(r.checked_out)}
                    </>
                  )}
                </p>
                <p>
                  Agreed {r.price == null ? "pending" : money(r.price)} ·{" "}
                  {r.terms}
                  <br />
                  Received {money(paid(r))}
                  <br />
                  <b>
                    {r.state === "cancelled"
                      ? "Review retained payments"
                      : r.price == null
                        ? "Price pending"
                        : "Balance " + money(balance(r))}
                  </b>
                </p>
                {rateLine(r) && <p>{rateLine(r)}</p>}
                {r.state !== "cancelled" && <PrintStay d={d} r={r} />}
                {r.price != null && balance(r) > 0 && btn("payment")}
                {r.state === "active" &&
                  (r.price == null ? btn("price") : btn("checkout"))}
                {r.state === "reserved" && (
                  <>
                    {btn("checkin")}
                    {btn("cancel")}
                  </>
                )}
                {live.includes(r) && (
                  <>
                    {btn("extend")}
                    {btn("move")}
                  </>
                )}
                {paymentsList(d.payments.filter((a) => a.rental === id))}
              </>
            )}
            {names[op] && (
              <form onSubmit={save}>
                <p>* Required · Eastern time</p>
                {booking && (
                  <label>
                    Space {space} · Customer
                    <select
                      value={cid}
                      onChange={(e) => {
                        C(+e.target.value);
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
                {((booking && !cid) ||
                  op === "customer" ||
                  op === "contact") && (
                  <>
                    {field("name", "Name", true)}
                    {field("phone", "Phone")}
                    {field("email", "Email", false, "email")}
                    {op !== "contact" && (
                      <>
                        <label>
                          <input type="checkbox" name="company" /> Company
                        </label>
                        {field("memo", "Customer notes")}
                      </>
                    )}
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
                    {field("plate", "Truck plate")}
                    {field("trailer", "Trailer plate")}
                    {field("unit", "Unit")}
                    {field("vehicleNotes", "Vehicle notes")}
                  </>
                )}
                {r && (op === "extend" || (op === "move" && late(r))) && (
                  <RevisedDeparture stay={r} />
                )}
                {(booking || op === "price") && (
                  <StayPrice
                    op={op}
                    requested={requested}
                    stay={op === "price" ? r : undefined}
                  />
                )}
                {booking && (
                  <>
                    <label>
                      Payment terms
                      <select name="terms">
                        <option value="departure">At departure</option>
                        <option value="advance">Advance</option>
                      </select>
                    </label>
                    {field("notes", "Stay notes")}
                  </>
                )}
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
                  <p>
                    Space {space} will reopen. The unpaid balance of{" "}
                    {money(balance(r))} stays on the record.
                  </p>
                )}
                {["block", "cancel", "refund", "correction"].includes(op) &&
                  field("reason", "Reason", true)}
                {["expense", "payment", "refund", "correction"].includes(op) &&
                  field(
                    "amount",
                    "Amount ($)",
                    true,
                    "number",
                    op === "payment" && r ? balance(r) : undefined,
                  )}
                {op === "payment" && (
                  <>
                    {r && rateLine(r) && (
                      <p>
                        {rateLine(r)}. Recording a payment keeps the agreed
                        rate.
                      </p>
                    )}
                    <label>
                      Method
                      <select
                        name="method"
                        defaultValue={
                          r?.rate_plan === "credit" ? "Square" : "Cash"
                        }
                      >
                        <option>Cash</option>
                        <option>Zelle</option>
                        <option value="Square">Square (manual)</option>
                      </select>
                    </label>
                    {field(
                      "note",
                      "Reference or note · Never enter card details",
                    )}
                  </>
                )}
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
                {op === "employee" && (
                  <>
                    {field("id", "Supabase Auth user UUID", true)}
                    {field("name", "Employee name", true)}
                    <label>
                      Role
                      <select name="role">
                        <option>staff</option>
                        <option>admin</option>
                        <option>disabled</option>
                      </select>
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
                {err && <p role="alert">{err}</p>}
                <button disabled={busy} className="primary">
                  {busy ? "Saving…" : names[op]}
                </button>
              </form>
            )}
          </article>
        </dialog>
      )}
    </>
  );
}
