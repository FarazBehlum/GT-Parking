import { useState } from "react";
import { actions } from "./history";
import {
  type Data,
  type Rental,
  type DeskItem,
  day,
  calendarDate,
  call,
  time,
  confirmationNumber,
  ledger,
  stamp,
  endOfStay,
} from "./model";

const phoneKey = (v: string) =>
  (v || "").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
const plateKey = (v: string) =>
  (v || "").toUpperCase().replace(/[^A-Z0-9]/g, "");

export function DuplicateWarning({
  d,
  phone,
  plate,
  account = 0,
  vehicle = 0,
  arrival,
  departure,
  waitId = 0,
  select,
}: {
  d: Data;
  phone?: string;
  plate?: string;
  account?: number;
  vehicle?: number;
  arrival?: string;
  departure?: string;
  waitId?: number;
  select?: (customer: number, truck: number) => void;
}) {
  const ph = phoneKey(
      phone || d.customers.find((c) => c.id === account)?.phone || "",
    ),
    tag = plateKey(
      plate || d.vehicles.find((v) => v.id === vehicle)?.plate || "",
    );
  const samePhone = (v: string) => ph.length >= 7 && phoneKey(v) === ph;
  const samePlate = (v: string) => !!tag && plateKey(v) === tag;
  const trucks = d.vehicles.filter(
    (v) => v.id !== vehicle && samePlate(v.plate),
  );
  const profiles = d.customers.filter(
    (c) =>
      (c.id !== account && samePhone(c.phone)) ||
      trucks.some((v) => v.customer === c.id),
  );
  const start = arrival
    ? Math.max(Date.now(), Date.parse(stamp(arrival + "T00:00")))
    : Date.now();
  const end =
    departure && Number.isFinite(Date.parse(departure))
      ? endOfStay(departure)
      : Infinity;
  const stays = ledger(d).live.filter(
    (r) =>
      (r.customer === account ||
        profiles.some((c) => c.id === r.customer) ||
        trucks.some((v) => v.id === r.vehicle) ||
        (vehicle && r.vehicle === vehicle)) &&
      Date.parse(r.arrival) < end &&
      (!r.departure ||
        Date.parse(r.departure) > start ||
        (r.state === "active" && Date.parse(r.departure) <= Date.now())),
  );
  const waiting = d.desk.filter(
    (x) =>
      x.id !== waitId &&
      x.kind === "wait" &&
      (samePhone(x.phone) || samePlate(x.plate)),
  );
  if (!profiles.length && !stays.length && !waiting.length) return null;
  return (
    <div className="duplicateReview" role="status">
      <strong>Check for a duplicate</strong>
      {profiles.map((c) => {
        const truck = trucks.find((v) => v.customer === c.id);
        return (
          <div key={c.id}>
            {c.name} · {truck ? "Plate " + truck.plate : "Same phone"}{" "}
            {select && (
              <button
                type="button"
                onClick={() => select(c.id, truck?.id || 0)}
              >
                Use existing {truck ? "vehicle" : "customer"}
              </button>
            )}
          </div>
        );
      })}
      {stays.map((r) => (
        <div key={r.id}>
          {confirmationNumber(r.id)} · Space {r.space} · {r.state} ·{" "}
          {calendarDate(day(r.arrival))} –{" "}
          {r.departure
            ? calendarDate(r.departure_date || day(r.departure))
            : "Open"}
        </div>
      ))}
      {waiting.map((w) => (
        <div key={w.id}>
          Waiting list #{w.id} · {w.name}
        </div>
      ))}
      <small>Review before saving. A company may have multiple trucks.</small>
    </div>
  );
}

export function DeskTools({
  d,
  tab,
  q,
  show,
  book,
  reload,
}: {
  d: Data;
  tab: number;
  q: string;
  show: (r: Rental) => void;
  book: (item: DeskItem) => void;
  reload: () => Promise<void>;
}) {
  const [adding, setAdding] = useState(false),
    [busy, setBusy] = useState(false),
    [error, fail] = useState(""),
    [closing, confirm] = useState(0);
  const [fields, setFields] = useState<Record<string, string>>({});
  const today = day(new Date()),
    wait = tab === 3;
  const match = (...parts: unknown[]) =>
    parts
      .join(" ")
      .toLowerCase()
      .replace(/[\s()-]/g, "")
      .includes(q.toLowerCase().replace(/[\s()-]/g, ""));
  async function save(action: string, p: Record<string, string | number>) {
    if (busy) return;
    setBusy(true);
    fail("");
    try {
      await call(action, p);
      setAdding(false);
      setFields({});
      confirm(0);
      await reload();
    } catch (e) {
      fail((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (tab === 5) {
    const events = d.activity.filter((e) =>
      match(
        e.actor,
        actions[e.action] || e.action,
        e.space,
        e.rental && confirmationNumber(e.rental),
        e.rental &&
          d.customers.find(
            (c) => c.id === d.rentals.find((r) => r.id === e.rental)?.customer,
          )?.name,
      ),
    );
    return (
      <div className="deskTools">
        <h3>Recent activity</h3>
        <small>Latest 75 actions across the lot · Eastern time</small>
        {!events.length && <p>No matching activity.</p>}
        {events.map((e) => {
          const stay = d.rentals.find((r) => r.id === e.rental);
          return (
            <div className="deskEntry" key={e.id}>
              <div>
                <strong>{actions[e.action] || e.action}</strong>
                {e.space && " · Space " + e.space}
                {["wait", "closeWait", "handover", "completeNote"].includes(
                  e.action,
                ) && " #" + e.record}
                <small>
                  {e.actor} · {time(e.created)} ET
                </small>
              </div>
              {stay && (
                <button onClick={() => show(stay)}>
                  {confirmationNumber(stay.id)}
                </button>
              )}
            </div>
          );
        })}
      </div>
    );
  }
  const list = d.desk.filter(
    (x) =>
      x.kind === (wait ? "wait" : "handover") &&
      match(
        x.name,
        x.phone,
        x.plate,
        x.note,
        x.id,
        d.employees.find((e) => e.id === x.employee)?.name,
      ),
  );
  const add = wait ? "Add to waiting list" : "Leave shift note";
  return (
    <div className="deskTools">
      <div className="deskTop">
        <div>
          <h3>{wait ? "Waiting list" : "Shift handover"}</h3>
          <small>
            {wait
              ? "Oldest requests first. Waiting does not hold a space."
              : "Open notes stay visible until a teammate marks them done."}
          </small>
        </div>
        {!adding && (
          <button
            className="primary"
            onClick={() => {
              setAdding(true);
              confirm(0);
              fail("");
            }}
          >
            {add}
          </button>
        )}
      </div>
      {adding && (
        <form
          onChange={(e) =>
            setFields(
              Object.fromEntries(new FormData(e.currentTarget)) as Record<
                string,
                string
              >,
            )
          }
          onSubmit={(e) => {
            e.preventDefault();
            void save(
              wait ? "wait" : "handover",
              Object.fromEntries(new FormData(e.currentTarget)) as Record<
                string,
                string
              >,
            );
          }}
        >
          {wait && (
            <>
              <label>
                Customer name
                <input name="name" required maxLength={140} />
              </label>
              <label>
                Phone
                <input type="tel" name="phone" required maxLength={32} />
              </label>
              <label>
                Truck plate
                <input name="plate" maxLength={30} />
              </label>
              <label>
                Arrival date
                <input
                  type="date"
                  name="arrivalDate"
                  min={today}
                  defaultValue={today}
                  required
                />
              </label>
              <label>
                Departure date
                <input
                  type="date"
                  name="departureDate"
                  min={fields.arrivalDate || today}
                  required
                />
              </label>
              <DuplicateWarning
                d={d}
                phone={fields.phone}
                plate={fields.plate}
                arrival={fields.arrivalDate}
                departure={fields.departureDate}
              />
            </>
          )}
          <label className="deskWide">
            {wait ? "Request notes" : "Shift note"}
            <textarea required={!wait} name="note" maxLength={1000} />
          </label>
          <div className="deskWide">
            <button className="primary" disabled={busy}>
              {wait ? "Save request" : "Post note"}
            </button>{" "}
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setAdding(false);
                setFields({});
                fail("");
              }}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
      {!list.length && !adding && (
        <p>
          {q
            ? "No matches."
            : wait
              ? "No pending requests."
              : "No open shift notes."}
        </p>
      )}
      {list.map((x) => (
        <div key={x.id} className="deskEntry">
          <div>
            {wait && (
              <>
                <strong>{x.name}</strong> ·{" "}
                <a href={"tel:" + x.phone.replace(/[^+0-9]/g, "")}>{x.phone}</a>{" "}
                {x.plate}
                <div>
                  {calendarDate(x.arrival)} – {calendarDate(x.departure)}{" "}
                  {x.departure < today && (
                    <b className="deskLate">Dates passed</b>
                  )}
                </div>
              </>
            )}
            {x.note && <p>{x.note}</p>}
            <small>
              #{x.id} · {d.employees.find((e) => e.id === x.employee)?.name} ·{" "}
              {time(x.created)} ET
            </small>
          </div>
          <div>
            {wait && (
              <button onClick={() => book(x)}>Check availability</button>
            )}
            {closing === x.id ? (
              <>
                <button
                  disabled={busy}
                  onClick={() =>
                    save(wait ? "closeWait" : "completeNote", { item: x.id })
                  }
                >
                  {wait ? "Confirm removal" : "Confirm done"}
                </button>
                <button onClick={() => confirm(0)}>Keep open</button>
              </>
            ) : (
              <button onClick={() => confirm(x.id)}>
                {wait ? "Remove" : "Mark done"}
              </button>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
