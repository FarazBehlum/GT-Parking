// Front desk arrivals and departures for today and for a chosen day, with
// fixed fictional stays and a fixed clock (10:00 a.m. Eastern, Dec 18, 2026).
import assert from "node:assert/strict";
import { deskLists, deskStatus, shiftDay } from "../.local-shift/desk-lists.js";

const now = new Date("2026-12-18T15:00:00Z");
const stay = (id, fields) => ({
  id,
  state: "reserved",
  arrival: "",
  departure: "",
  checked_in: "",
  checked_out: "",
  ...fields,
});
const rentals = [
  stay(1, {
    arrival: "2026-12-18T17:00:00Z",
    departure: "2026-12-20T16:00:00Z",
  }),
  stay(2, {
    arrival: "2026-12-16T17:00:00Z",
    departure: "2026-12-22T16:00:00Z",
  }),
  stay(3, {
    state: "active",
    arrival: "2026-12-15T14:00:00Z",
    checked_in: "2026-12-15T14:00:00Z",
    departure: "2026-12-18T20:00:00Z",
  }),
  stay(4, {
    state: "active",
    arrival: "2026-12-10T14:00:00Z",
    checked_in: "2026-12-10T14:00:00Z",
    departure: "2026-12-17T16:00:00Z",
  }),
  stay(5, {
    state: "closed",
    arrival: "2026-12-12T14:00:00Z",
    checked_in: "2026-12-12T14:00:00Z",
    departure: "2026-12-13T16:00:00Z",
    checked_out: "2026-12-14T19:00:00Z",
  }),
  stay(6, {
    state: "cancelled",
    arrival: "2026-12-19T17:00:00Z",
    departure: "2026-12-21T16:00:00Z",
  }),
  stay(7, {
    lease_type: "term",
    arrival: "2026-12-19T17:00:00Z",
    departure: "2027-03-01T16:00:00Z",
  }),
  stay(8, {
    arrival: "2026-12-19T17:00:00Z",
    departure: "2026-12-21T16:00:00Z",
    departure_date: "2026-12-21",
  }),
  // 10 p.m. Eastern on December 19 is already December 20 in UTC.
  stay(9, {
    arrival: "2026-12-20T03:00:00Z",
    departure: "2026-12-22T16:00:00Z",
  }),
];
const d = { rentals };
const ids = (list) => list.map((r) => r.id).sort((a, b) => a - b);
const on = (date) => deskLists(d, date, now);
const label = (id, list, date) =>
  deskStatus(
    rentals.find((r) => r.id === id),
    list,
    date,
    now,
  );

// Today keeps the work queues: still to arrive, still to leave, overdue.
const today = on("2026-12-18");
assert.deepEqual(ids(today.arrivals), [1, 2]);
assert.deepEqual(ids(today.departures), [3]);
assert.deepEqual(ids(today.overdue), [4]);
assert.equal(label(1, 0, "2026-12-18").label, "Expected arrival");
assert.equal(label(2, 0, "2026-12-18").label, "Late arrival");
assert.equal(label(2, 0, "2026-12-18").late, true);
assert.equal(label(3, 1, "2026-12-18").label, "Due out");

// A later day lists what is booked; leases and cancelled stays are left out.
assert.deepEqual(ids(on("2026-12-19").arrivals), [8, 9]);
assert.deepEqual(ids(on("2026-12-20").arrivals), []);
assert.deepEqual(ids(on("2026-12-20").departures), [1]);
assert.deepEqual(ids(on("2026-12-21").departures), [8]);
assert.equal(label(8, 0, "2026-12-19").label, "Expected arrival");
assert.equal(label(8, 1, "2026-12-21").label, "Due out");
assert.equal(label(8, 1, "2026-12-21").date, "2026-12-21");
assert.deepEqual(ids(on("2026-12-22").departures), [2, 9]);

// An earlier day shows what happened, with times for arrivals and departures.
assert.deepEqual(ids(on("2026-12-15").arrivals), [3]);
assert.deepEqual(label(3, 0, "2026-12-15"), {
  label: "Arrived",
  late: false,
  at: "2026-12-15T14:00:00Z",
  date: "2026-12-15",
});
assert.deepEqual(ids(on("2026-12-16").arrivals), [2]);
assert.equal(label(2, 0, "2026-12-16").label, "Not arrived");
assert.deepEqual(ids(on("2026-12-17").departures), [4]);
assert.equal(label(4, 1, "2026-12-17").label, "Overdue");
assert.equal(label(4, 1, "2026-12-17").late, true);
// A stay that left a day late is listed on the day it left.
assert.deepEqual(ids(on("2026-12-13").departures), []);
assert.deepEqual(ids(on("2026-12-14").departures), [5]);
assert.deepEqual(label(5, 1, "2026-12-14"), {
  label: "Left",
  late: false,
  at: "2026-12-14T19:00:00Z",
  date: "2026-12-13",
});

// Day steps cross months, leap days and daylight saving changes.
assert.equal(shiftDay("2026-12-31", 1), "2027-01-01");
assert.equal(shiftDay("2024-03-01", -1), "2024-02-29");
assert.equal(shiftDay("2026-03-08", 1), "2026-03-09");
assert.equal(shiftDay("2026-11-01", -1), "2026-10-31");
console.log("Front desk arrivals and departures by day passed");
