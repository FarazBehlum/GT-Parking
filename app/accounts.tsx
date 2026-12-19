import { chargeTotal, discountTotal } from "./model";
import { useState } from "react";
import { Building2, UserRound, ChevronRight } from "lucide-react";
import { ledger, money, type Data, type Rental, type Person } from "./model";

function accounts(d: Data) {
  const paid = new Map<number, number>();
  for (const p of d.payments)
    paid.set(p.rental, (paid.get(p.rental) || 0) + Math.round(p.amount * 100));
  const map = new Map(
    d.customers.map((c) => [
      c.id,
      {
        person: c,
        vehicles: 0,
        stays: [] as Rental[],
        paid: 0,
        due: 0,
        pending: 0,
        parked: 0,
        reserved: 0,
      },
    ]),
  );
  for (const v of d.vehicles) {
    const a = map.get(v.customer);
    if (a) a.vehicles++;
  }
  for (const s of d.rentals) {
    const a = map.get(s.customer);
    if (!a) continue;
    a.stays.push(s);
    if (s.state === "cancelled") continue;
    if (s.state === "active") a.parked++;
    if (s.state === "reserved") a.reserved++;
    if (d.reportScope?.stays.includes(s.id)) continue;
    const net = paid.get(s.id) || 0;
    a.paid += net;
    if (s.price == null) a.pending++;
    else
      a.due +=
        Math.round((s.price + chargeTotal(s) - discountTotal(s)) * 100) - net;
  }
  return map;
}

export function Directory({
  edit,
  d,
  open,
  add,
  match,
}: {
  d: Data;
  edit: (id: number) => void;
  open: (id: number) => void;
  add: () => void;
  match: (id: number) => boolean;
}) {
  const [type, filter] = useState("all");
  const rows = [...accounts(d).values()]
    .filter(
      (a) =>
        match(a.person.id) &&
        (type === "all" ||
          (type === "company"
            ? a.person.company
            : type === "individual"
              ? !a.person.company
              : type === "due"
                ? a.due > 0
                : a.parked > 0)),
    )
    .sort((a, b) => a.person.name.localeCompare(b.person.name));
  return (
    <section className="directory">
      <div className="accountBar">
        <select
          aria-label="Account filter"
          value={type}
          onChange={(e) => filter(e.target.value)}
        >
          <option value="all">All customers</option>
          <option value="company">Companies</option>
          <option value="individual">Individuals</option>
          <option value="due">Balance due</option>
          <option value="parked">Parked now</option>
        </select>
        <small role="status">
          {rows.length} {rows.length === 1 ? "account" : "accounts"}
        </small>
        <span className="grow" />
        <button className="primary" onClick={add}>
          Add customer
        </button>
      </div>
      <div className="accountColumns">
        <span>Customer</span>
        <span>Vehicles</span>
        <span>Parked / reserved</span>
        <span>Balance due</span>
      </div>
      {rows.map(({ person: c, vehicles, parked, reserved, due, pending }) => (
        <div className="customerLine" key={c.id}>
          <button className="accountRow" onClick={() => open(c.id)}>
            <span className="accountName">
              {c.company ? <Building2 size={18} /> : <UserRound size={18} />}
              <span>
                {c.name}
                <small>
                  {c.company ? "Company" : "Individual"} ·{" "}
                  {c.phone || c.email || "#" + c.id}
                </small>
              </span>
            </span>
            <span>
              {vehicles}
              <small> vehicles</small>
            </span>
            <span>
              {parked} / {reserved}
              <small> parked / reserved</small>
            </span>
            <span className={due > 0 ? "amountDue" : ""}>
              {money(due / 100)}
              {pending > 0 && <small>{pending} unpriced</small>}
            </span>
            <ChevronRight size={16} />
          </button>
          <button
            className="customerEdit"
            aria-label={"Edit customer " + c.name}
            onClick={() => edit(c.id)}
          >
            Edit
          </button>
        </div>
      ))}
      {!rows.length && <p>No matching accounts.</p>}
    </section>
  );
}

export function AccountSummary({ d, person }: { d: Data; person: Person }) {
  const a = accounts(d).get(person.id)!;
  return (
    <>
      <div className="accountTotals">
        <div>
          Balance due<strong>{money(a.due / 100)}</strong>
        </div>
        <div>
          Net paid<strong>{money(a.paid / 100)}</strong>
        </div>
        <div>
          Parked<strong>{a.parked}</strong>
        </div>
        <div>
          Reserved<strong>{a.reserved}</strong>
        </div>
      </div>
      <small>
        All vehicles · Excludes cancelled stays
        {a.pending ? " · " + a.pending + " unpriced" : ""}
      </small>
      {person.billing_address && (
        <p>
          <b>Billing address</b>
          <br />
          {person.billing_address}
        </p>
      )}
    </>
  );
}

export function AccountStays({
  d,
  id,
  rows,
}: {
  d: Data;
  id: number;
  rows: (list: Rental[]) => React.ReactNode;
}) {
  const [truck, setTruck] = useState("");
  const [state, setState] = useState("");
  const { balance } = ledger(d);
  const list = d.rentals.filter(
    (r) =>
      r.customer === id &&
      (!truck || r.vehicle === Number(truck)) &&
      (!state ||
        (state === "due"
          ? r.price != null && balance(r) > 0
          : r.state === state)),
  );
  return (
    <>
      <h3>Stay history</h3>
      <div className="historyFilters">
        <select
          aria-label="Filter account vehicle"
          value={truck}
          onChange={(e) => setTruck(e.target.value)}
        >
          <option value="">All vehicles</option>
          {d.vehicles
            .filter((v) => v.customer === id)
            .map((v) => (
              <option value={v.id} key={v.id}>
                {[v.plate, v.unit, v.trailer].filter(Boolean).join(" · ")}
              </option>
            ))}
        </select>
        <select
          aria-label="Filter account stays"
          value={state}
          onChange={(e) => setState(e.target.value)}
        >
          <option value="">All stays</option>
          <option value="due">Balance due</option>
          <option value="active">Parked</option>
          <option value="reserved">Reserved</option>
          <option value="closed">Closed</option>
          <option value="cancelled">Cancelled</option>
        </select>
      </div>
      {state === "due" && (
        <p>
          Selected balance{" "}
          {money(
            list
              .filter((r) => !d.reportScope?.stays.includes(r.id))
              .reduce((n, r) => n + balance(r), 0),
          )}
          {d.reportScope && " · Tests excluded"}
        </p>
      )}
      {rows(list)}
    </>
  );
}

export function DriverPicker({ d, account }: { d: Data; account: number }) {
  const drivers = d.contacts.filter(
    (c) => c.authorized && c.customer === account,
  );
  const [selected, select] = useState(drivers.length ? "" : "new");
  return (
    <fieldset className="stayPrice">
      <legend>Authorized driver</legend>
      <label>
        Driver *
        <select
          required
          value={selected}
          onChange={(e) => select(e.target.value)}
        >
          <option value="">Select a driver</option>
          {drivers.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} {c.phone}
            </option>
          ))}
          <option value="new">Authorize a new driver</option>
        </select>
      </label>
      {selected === "new" ? (
        <>
          <label>
            Driver name *<input name="driverName" required />
          </label>
          <label>
            Driver phone
            <input type="tel" name="driverPhone" />
          </label>
          <label>
            <input type="checkbox" name="confirmed" required /> I confirmed this
            driver’s authorization with the company.
          </label>
        </>
      ) : (
        <input type="hidden" name="driver" value={selected} />
      )}
    </fieldset>
  );
}

export function DriverList({
  company,
  d,
  change,
}: {
  company: Person;
  d: Data;
  change: (contact: number, action: string) => void;
}) {
  const drivers = d.contacts.filter(
    (c) => c.customer === company.id && c.authorized,
  );
  const contacts = d.contacts.filter(
    (c) => c.customer === company.id && !c.authorized,
  );
  return (
    <>
      {company.company && (
        <>
          <h3>Authorized drivers</h3>
          {!drivers.length && (
            <p>Company check-in requires an authorized driver.</p>
          )}
          {drivers.map((c) => (
            <div className="accountBar" key={c.id}>
              <span>
                {c.name}
                <small>
                  {c.phone} {c.email}
                </small>
              </span>
              <span className="grow" />
              <button onClick={() => change(c.id, "revokeDriver")}>
                Revoke
              </button>
            </div>
          ))}
          <button onClick={() => change(0, "authorize")}>
            Add authorized driver
          </button>
        </>
      )}
      <h3>Contacts</h3>
      {(company.company ? contacts : [...drivers, ...contacts]).map((c) => (
        <div className="accountBar" key={c.id}>
          <span>
            {c.name}
            <small>
              {c.phone} {c.email}
            </small>
          </span>
          <span className="grow" />
          {company.company && (
            <button onClick={() => change(c.id, "authorize")}>
              Authorize driver
            </button>
          )}
        </div>
      ))}
    </>
  );
}
