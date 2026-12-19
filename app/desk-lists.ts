import { day, outDate, type Data, type Rental } from "./model";

// Moves a yyyy-MM-dd date by whole days without time zone drift.
export function shiftDay(date: string, by: number) {
  const next = new Date(date + "T12:00:00Z");
  next.setUTCDate(next.getUTCDate() + by);
  return next.toISOString().slice(0, 10);
}

export type DeskList = "arrivals" | "departures" | "staying" | "overdue";

// Front desk lists. Today is the work queue: arrivals still expected through
// today and departures still due today. Any other day lists every stay that
// arrived or is booked to arrive that day, and every stay that left or is due
// to leave. Leases and cancelled stays are left out. Staying is everyone
// checked in right now, overdue stays included, whatever the chosen day.
export function deskLists(d: Data, date: string, now = new Date()) {
  const today = day(now),
    time = now.getTime();
  const live = d.rentals.filter(
    (r) => r.state === "active" || r.state === "reserved",
  );
  const active = live.filter((r) => r.state === "active");
  const stays = d.rentals.filter(
    (r) => r.state !== "cancelled" && !r.lease_type,
  );
  const leavesOn = (r: Rental) =>
    r.state === "closed"
      ? r.checked_out
        ? day(r.checked_out)
        : ""
      : outDate(r);
  const isToday = date === today;
  return {
    arrivals: isToday
      ? live.filter(
          (r) =>
            !r.lease_type && r.state === "reserved" && day(r.arrival) <= today,
        )
      : stays.filter((r) => day(r.checked_in || r.arrival) === date),
    departures: isToday
      ? active.filter(
          (r) =>
            r.departure &&
            outDate(r) === today &&
            Date.parse(r.departure) > time,
        )
      : stays.filter((r) => leavesOn(r) === date),
    staying: active,
    overdue: active.filter(
      (r) => r.departure && Date.parse(r.departure) <= time,
    ),
  };
}

// What a row says in each list.
export function deskStatus(
  r: Rental,
  list: DeskList,
  date: string,
  now = new Date(),
) {
  const today = day(now);
  const arrived = list === "arrivals" && !!r.checked_in;
  const left = list === "departures" && r.state === "closed";
  const late =
    list === "overdue" ||
    (list === "arrivals" && !arrived && day(r.arrival) < today) ||
    (list !== "arrivals" &&
      r.state === "active" &&
      !!r.departure &&
      Date.parse(r.departure) <= now.getTime());
  return {
    label: arrived
      ? "Arrived"
      : left
        ? "Left"
        : list === "arrivals"
          ? late
            ? date === today
              ? "Late arrival"
              : "Not arrived"
            : "Expected arrival"
          : late
            ? "Overdue"
            : list === "staying"
              ? outDate(r) === today
                ? "Due out today"
                : "Staying"
              : "Due out",
    late,
    at: arrived ? r.checked_in : left ? r.checked_out : "",
    date: list === "arrivals" ? day(r.arrival) : outDate(r),
  };
}

// When a checked-in stay came in and is due out, such as "In Dec 15 · Out
// Dec 22". Dates outside the current year show the year.
export function stayWindow(r: Rental, now = new Date()) {
  const year = day(now).slice(0, 4);
  const short = (date: string) =>
    new Date(date + "T12:00:00Z").toLocaleDateString("en-US", {
      timeZone: "UTC",
      month: "short",
      day: "numeric",
      year: date.startsWith(year) ? undefined : "numeric",
    });
  const out = outDate(r);
  return (
    "In " +
    short(day(r.checked_in || r.arrival)) +
    " · " +
    (out ? "Out " + short(out) : "No departure date")
  );
}
