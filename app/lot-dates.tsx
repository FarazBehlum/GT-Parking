import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import {
  calendarDate,
  bookingNames,
  ledger,
  money,
  confirmationNumber,
  day,
  type Data,
} from "./model";
import { dayLabels, type DayView } from "./lot-day";

export function LotDates({
  date,
  choose,
}: {
  date: string;
  choose: (date: string) => void;
}) {
  return (
    <div className="lotNav" role="group" aria-label="Lot date navigation">
      <input
        type="date"
        aria-label="Lot date"
        title="View a full day in Eastern time"
        value={date}
        min="1000-01-01"
        max="9998-12-31"
        onChange={(e) => {
          if (e.target.validity.valid) choose(e.target.value);
        }}
      />
      <button aria-pressed={!date} onClick={() => choose("")}>
        Live
      </button>
    </div>
  );
}
export function DateSpace({
  data,
  view,
  id,
  close,
}: {
  data: Data;
  view: DayView;
  id: number;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  const bay = view.spaces.get(id)!;
  const { customer, vehicle, balance } = ledger(data);
  const next = data.rentals
    .filter(
      (r) =>
        r.space === id &&
        r.state === "reserved" &&
        !r.no_show &&
        day(r.arrival) > view.date,
    )
    .sort((a, b) => Date.parse(a.arrival) - Date.parse(b.arrival))[0];
  return (
    <dialog
      className="dateSpace"
      ref={ref}
      onCancel={close}
      aria-labelledby="lotSpaceTitle"
    >
      <div>
        <h2 id="lotSpaceTitle">Space {id}</h2>
        <button aria-label="Close space details" onClick={close}>
          <X size={18} />
        </button>
      </div>
      <p>
        {calendarDate(view.date)} · {dayLabels[bay.state]} · Read only
      </p>
      {bay.state === 8 && (
        <p>No parking or block history was recorded for this date.</p>
      )}
      {bay.blocked && <p>Blocked for all or part of this day.</p>}
      {bay.segments.map(({ r, from, to, overdue }, index) => {
        const v = vehicle(r.vehicle);
        return (
          <section key={r.id + "-" + index}>
            <strong>{bookingNames(customer(r.customer), r).label}</strong>
            <p>
              {confirmationNumber(r.id)} ·{" "}
              {r.lease_type
                ? "Lease"
                : r.rate_plan === "monthly"
                  ? "Monthly"
                  : r.state === "reserved"
                    ? "Reservation"
                    : "Stay"}
            </p>
            <p>
              {calendarDate(day(new Date(from)))} –{" "}
              {Number.isFinite(to)
                ? calendarDate(day(new Date(to - (r.checked_out ? 0 : 1))))
                : overdue
                  ? "Overdue, still checked in"
                  : "Open-ended"}
            </p>
            {(v?.plate || v?.trailer) && (
              <p>{[v.plate, v.trailer].filter(Boolean).join(" · ")}</p>
            )}
            <p>
              {r.price == null
                ? "Price pending"
                : "Agreed " +
                  money(r.price) +
                  " · Current balance " +
                  money(balance(r))}
            </p>
          </section>
        );
      })}
      {bay.renewal && (
        <p>
          Monthly renewal unconfirmed · {confirmationNumber(bay.renewal.id)}.
          Excluded from occupancy until renewed.
        </p>
      )}
      {next && (
        <p>
          Next scheduled hold · {calendarDate(day(next.arrival))} ·{" "}
          {confirmationNumber(next.id)}
        </p>
      )}
      {!view.past && (
        <small>
          Check Availability for the full requested stay before booking.
        </small>
      )}
    </dialog>
  );
}
