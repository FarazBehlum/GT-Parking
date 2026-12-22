import type { BookingWindow, Data } from "./model";

// Where an employee was and what they had typed, kept only in this browser tab
// so a reload or an automatic sign-out does not lose unfinished work. It is
// cleared on Sign out, ignored for any other employee and dropped after 12 hours.
const storageKey = "gt-parking-workspace";
const maxAge = 12 * 3600_000;

export type Field = [name: string, value: string];
export type Workspace = {
  who: string;
  at: number;
  page: number;
  op: string;
  id: number;
  space: number;
  cid: number;
  vid: number;
  original: number;
  bookFor: number;
  contractPlan?: "monthly" | "lease";
  // Invoices & receipts showing every space booked together.
  group?: boolean;
  waitId?: number;
  requested?: BookingWindow;
  fields?: Field[];
  // Set while a save is on its way, so a reload then never reopens a form
  // that may already have been recorded.
  sending?: boolean;
};

function store() {
  try {
    return window.sessionStorage;
  } catch {
    return undefined;
  }
}

export function readWorkspace(who: string): Workspace | undefined {
  try {
    const saved = JSON.parse(
      store()?.getItem(storageKey) || "null",
    ) as Workspace | null;
    if (saved && saved.who === who && Date.now() - saved.at < maxAge)
      return saved;
  } catch {
    // An unreadable entry is discarded below.
  }
  forgetWorkspace();
  return undefined;
}

export function saveWorkspace(workspace: Workspace) {
  try {
    store()?.setItem(storageKey, JSON.stringify(workspace));
  } catch {
    // Without storage the page still works; it just cannot resume.
  }
}

export function forgetWorkspace() {
  try {
    store()?.removeItem(storageKey);
  } catch {
    // Nothing to clear.
  }
}

// Choosing Sign out ends the shift on this tab, so unfinished entries go too.
export function signOut() {
  forgetWorkspace();
  window.dispatchEvent(new Event("hostedLogout"));
}

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
const notSaved = new Set([
  "hidden",
  "file",
  "password",
  "submit",
  "button",
  "reset",
  "image",
]);

// Controls without a name can opt in with data-draft="name".
const draftName = (el: Control) => el.name || el.dataset.draft || "";

function controls(form: HTMLFormElement) {
  return [...form.elements].filter(
    (el): el is Control =>
      ((el instanceof HTMLInputElement &&
        !notSaved.has(el.type) &&
        // Confirmation boxes are ticked again on purpose after a reload.
        !(el.type === "checkbox" && el.required)) ||
        el instanceof HTMLSelectElement ||
        el instanceof HTMLTextAreaElement) &&
      !el.disabled &&
      !!draftName(el),
  );
}

const isToggle = (el: Control): el is HTMLInputElement =>
  el instanceof HTMLInputElement &&
  (el.type === "checkbox" || el.type === "radio");

export function snapshot(form: HTMLFormElement): Field[] {
  const fields: Field[] = [];
  for (const el of controls(form)) {
    if (el instanceof HTMLInputElement && el.type === "radio") {
      if (el.checked) fields.push([draftName(el), el.value]);
    } else
      fields.push([
        draftName(el),
        isToggle(el) ? (el.checked ? "on" : "") : el.value,
      ]);
  }
  return fields;
}

const valueSetter = (el: Control) =>
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value")!.set!;

// Puts saved values back through the same events typing would send, so
// fields that depend on others (dates, rate plan, company) update as well.
// Returns how many controls changed; call again until it returns 0.
export function refill(form: HTMLFormElement, fields: Field[]) {
  const all = controls(form);
  const seen: Record<string, number> = {};
  let changed = 0;
  for (const [name, value] of fields) {
    const same = all.filter((el) => draftName(el) === name);
    if (same[0] instanceof HTMLInputElement && same[0].type === "radio") {
      const pick = same.find((el) => el.value === value) as HTMLInputElement;
      if (pick && !pick.checked) {
        pick.click();
        changed++;
      }
      continue;
    }
    const n = (seen[name] = (seen[name] ?? -1) + 1);
    const el = same[n];
    if (!el) continue;
    if (isToggle(el)) {
      if (el.checked !== (value !== "")) {
        el.click();
        changed++;
      }
    } else if (el.value !== value) {
      valueSetter(el).call(el, value);
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
      changed++;
    }
  }
  return changed;
}

// Forms that create something new keep what was typed. Forms that change an
// existing stay, payment or profile record its version when they open, so a
// reload reopens that stay or profile instead of restoring older values.
const draftForms = [
  "walk",
  "priorWalk",
  "reserve",
  "customer",
  "vehicle",
  "contact",
  "expense",
];
export const keepsDraft = (op: string) => draftForms.includes(op);

const onStay = [
  "stay",
  "history",
  "documents",
  "payment",
  "details",
  "reschedule",
  "price",
  "checkin",
  "undoCheckin",
  "checkout",
  "cancel",
  "noShow",
  "move",
  "backdate",
  "renew",
  "endLease",
];
const onSpace = [
  "space",
  "walk",
  "priorWalk",
  "reserve",
  "block",
  "unblock",
  "layout",
];
const onPerson = [
  "person",
  "customerHistory",
  "group",
  "vehicle",
  "contact",
  "editProfile",
  "editVehicle",
  "authorize",
  "revokeDriver",
];

// Decides what to reopen for this employee, checking that the page is still
// allowed for their role and that the stay, space or customer still exists.
export function resumeFrom(d: Data) {
  const saved = readWorkspace(d.me);
  if (!saved) return undefined;
  const role = d.employees.find((e) => e.id === d.me)?.role;
  const allowed =
    role === "admin"
      ? saved.page >= 0 && saved.page <= 15
      : [0, 1, 2, 3, 4, 5, 7, 8, 9, 10, 11, 12, 13].includes(saved.page) ||
        (saved.page === 14 && role === "manager");
  const page = allowed ? saved.page : 0;
  const stay = d.rentals.find((r) => r.id === saved.id);
  const space = d.spaces.find((s) => s.id === saved.space);
  const person = d.customers.find((c) => c.id === saved.cid);
  const truck = d.vehicles.find(
    (v) => v.id === saved.vid && v.customer === saved.cid,
  );
  const reopen: Record<string, boolean> = {
    stay: !!stay,
    history: !!stay,
    documents: stay
      ? stay.state !== "cancelled" || !!stay.cancelled_at
      : !!person,
    space: !!space,
    walk: !!space && !space.blocked,
    priorWalk:
      (role === "admin" || role === "manager") && !!space && !space.blocked,
    reserve: !!space && !space.blocked,
    person: !!person,
    customerHistory: !!person,
    group: !!person?.company,
    vehicle: !!person,
    contact: !!person,
    customer: true,
    expense: true,
  };
  const parent = onStay.includes(saved.op)
    ? stay
      ? "stay"
      : ""
    : onSpace.includes(saved.op)
      ? space
        ? "space"
        : ""
      : onPerson.includes(saved.op) && person
        ? "person"
        : "";
  // A save that was on its way may have been recorded; show its stay instead.
  const keep = reopen[saved.op] && !(saved.sending && keepsDraft(saved.op));
  const op = keep ? saved.op : parent;
  const booking = op === "walk" || op === "priorWalk" || op === "reserve";
  return {
    page,
    op,
    group: op === "documents" && !!saved.group,
    id: stay ? saved.id : 0,
    space: space ? saved.space : 0,
    cid: person ? saved.cid : 0,
    vid: truck ? saved.vid : 0,
    original: d.payments.some((p) => p.id === saved.original)
      ? saved.original
      : 0,
    bookFor:
      page === 7 && d.customers.some((c) => c.id === saved.bookFor)
        ? saved.bookFor
        : 0,
    contractPlan: page === 7 ? saved.contractPlan : undefined,
    waiting: page === 7 ? d.desk.find((i) => i.id === saved.waitId) : undefined,
    requested: booking ? saved.requested : undefined,
    fields: keep && keepsDraft(op) ? saved.fields : undefined,
  };
}
