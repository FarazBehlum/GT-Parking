import {
  day,
  stamp,
  endOfStay,
  anniversary,
  type Data,
  type Rental,
} from "./model";

export const dayLabels = [
  "Available",
  "Reserved",
  "Daily / weekly",
  "Renewal uncertain",
  "Conflict",
  "Blocked",
  "Leased",
  "Monthly",
  "Unknown",
];
export const dateShift = (date: string, n: number) =>
  new Date(Date.parse(date + "T12:00:00Z") + n * 86400000)
    .toISOString()
    .slice(0, 10);
export type Segment = {
  r: Rental;
  start: number;
  end: number;
  from: number;
  to: number;
  overdue: boolean;
};
export type BayDay = {
  state: number;
  segments: Segment[];
  blocked: boolean;
  renewal?: Rental;
};
export type DayView = {
  date: string;
  past: boolean;
  spaces: Map<number, BayDay>;
  used: number;
  arrivals: number;
  departures: number;
  percent: number;
};

export function lotDay(data: Data, date: string, today: string): DayView {
  const past = date < today,
    start = Date.parse(stamp(date + "T00:00")),
    end = endOfStay(date);
  const midnight = Date.parse(stamp(today + "T00:00"));
  const spaces = new Map<number, BayDay>();
  for (const s of data.spaces)
    spaces.set(s.id, {
      state: past ? 8 : 0,
      segments: [],
      blocked: !past && !!s.blocked,
    });
  const moves = new Map<number, { at: number; space: number }[]>();
  const changes = new Map<number, { at: number; blocked: boolean }[]>();
  for (const e of data.timeline || []) {
    const space = Number(e.space),
      at = Date.parse(e.at);
    if (!spaces.has(space) || !Number.isFinite(at)) continue;
    if (e.action === "move" && e.rental) {
      const list = moves.get(e.rental) || [];
      list.push({ at, space });
      moves.set(e.rental, list);
    } else if (e.action !== "move" && at < end && date <= today) {
      const list = changes.get(space) || [];
      list.push({ at, blocked: e.action === "block" });
      changes.set(space, list);
    }
  }
  for (const [id, events] of changes) {
    // A block active at midnight or imposed later affects full-day availability.
    const sorted = events.sort((a, b) => b.at - a.at);
    const prior = sorted.find((e) => e.at <= start);
    const bay = spaces.get(id)!;
    bay.blocked =
      bay.blocked ||
      !!prior?.blocked ||
      sorted.some((e) => e.blocked && e.at > start);
  }
  let arrivals = 0,
    departures = 0;
  for (const r of data.rentals) {
    if (r.state === "cancelled" || r.no_show) continue;
    const lease = !!r.lease_type,
      monthly = r.rate_plan === "monthly" || !!r.monthly_start;
    if (past && !r.checked_in && !lease) continue;
    if (r.state === "closed" && !lease && !r.checked_out) continue;
    const from = Date.parse(r.checked_in || r.arrival);
    const planned = r.departure_date
      ? endOfStay(r.departure_date)
      : r.departure
        ? Date.parse(r.departure)
        : Infinity;
    const overdue = r.state === "active" && planned <= midnight;
    const actual = r.checked_out ? Date.parse(r.checked_out) : null;
    const to =
      actual !== null
        ? lease
          ? Math.min(actual, planned)
          : actual
        : overdue
          ? Infinity
          : planned;
    if (!Number.isFinite(from) || to <= from || from >= end) continue;
    if (to <= start) {
      if (
        monthly &&
        !lease &&
        !actual &&
        r.state !== "closed" &&
        Number.isFinite(to)
      ) {
        const next = day(new Date(to));
        if (date >= next && date < anniversary(next, 1))
          spaces.get(r.space)!.renewal = r;
      }
      continue;
    }
    if (!lease) {
      if (from >= start) arrivals++;
      if (
        (actual !== null && actual >= start && actual < end) ||
        (!past && actual === null && to > start && to <= end)
      )
        departures++;
    }
    const place = (id: number, left: number, right: number) => {
      const a = Math.max(left, start, from),
        b = Math.min(right, end, to);
      if (a < b)
        spaces
          .get(id)
          ?.segments.push({ r, start: a, end: b, from, to, overdue });
    };
    let bay = r.space,
      right = to;
    if (r.checked_in) {
      for (const m of (moves.get(r.id) || []).sort((a, b) => b.at - a.at)) {
        if (m.at <= from || m.at >= to) continue;
        place(bay, m.at, right);
        bay = m.space;
        right = m.at;
      }
    }
    place(bay, from, right);
  }
  let used = 0;
  for (const bay of spaces.values()) {
    const list = bay.segments.sort((a, b) => a.start - b.start);
    if (!list.length) {
      if (bay.blocked) bay.state = 5;
      else if (bay.renewal && !past) bay.state = 3;
      continue;
    }
    used++;
    const { r } = list[list.length - 1];
    const overlap = list.some((x, i) => i > 0 && list[i - 1].end > x.start);
    bay.state = overlap
      ? 4
      : r.lease_type
        ? 6
        : r.rate_plan === "monthly" || r.monthly_start
          ? 7
          : r.state === "reserved"
            ? 1
            : 2;
  }
  return {
    date,
    past,
    spaces,
    used,
    arrivals,
    departures,
    percent: Math.round((100 * used) / Math.max(1, spaces.size)),
  };
}
