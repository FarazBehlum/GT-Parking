import { useEffect, useState, type FormEvent } from "react";
import { RefreshCw, ChevronRight, ArrowLeft, LockKeyhole } from "lucide-react";
import {
  call,
  day,
  time,
  calendarDate,
  confirmationNumber,
  type Rental,
  type Data,
  type Input,
} from "./model";
import { compress } from "./inspections";

export type ReportSource = {
  space?: number;
  rental?: number;
  check?: number;
  id?: number;
  parent?: number;
  area?: string;
};
type Entry = {
  id: number;
  created: string;
  actor: string;
  status: string;
  note: string;
  assigned?: string;
  due?: string;
  attached: boolean;
  action?: string;
};
export type Ticket = ReportSource & {
  id: number;
  kind: string;
  title: string;
  occurred: string;
  urgent: boolean;
  held: boolean;
  inspection?: number;
  observation?: {
    source: string;
    recorded: string;
    inspector: string;
    round: number;
    seen: string;
    note: string;
    identifier: string;
    attached: boolean;
  };
  customer?: number;
  entries: Entry[];
};
const locationName = (t: Ticket) => (t.space ? "Space " + t.space : t.area);
const areas = [
  "Workshop",
  "Office",
  "Gate 1",
  "Gate 2",
  "Reserved parking area",
  "Drive aisle",
  "Perimeter",
  "Other",
];
const today = () => day(new Date());
const late = (e: Entry) => e.status !== "Resolved" && e.due && e.due < today();
const rank = (t: Ticket) =>
  t.entries[0].status === "Resolved"
    ? 4
    : t.urgent
      ? 0
      : late(t.entries[0])
        ? 1
        : t.held
          ? 2
          : 3;

export function Reports({
  d,
  source,
  show,
  reload,
}: {
  d: Data;
  source?: ReportSource;
  show: (r: Rental) => void;
  reload: () => Promise<void>;
}) {
  const [rows, setRows] = useState<Ticket[]>([]);
  const [id, pick] = useState(source?.id || 0);
  const [draft, start] = useState<ReportSource | undefined>(
    source?.id ? undefined : source,
  );
  const [kind, choose] = useState(
    source?.rental && !source.check ? "Incident" : "Maintenance",
  );
  const [space, spot] = useState(source?.space || 0);
  const [status, change] = useState("");
  const [tab, filter] = useState("Active");
  const [query, search] = useState("");
  const [error, fail] = useState("");
  const [busy, lock] = useState(false);
  const [photo, view] = useState<{ id: number; url: string }>();
  const staff = (value?: string) =>
    d.employees.find((e) => e.id === value)?.name || "Unassigned";
  const customer = (t: Ticket) =>
    d.customers.find((c) => c.id === t.customer)?.name;
  const current = rows.find((t) => t.id === id);
  const last = current?.entries[0];
  const selectedSpace = current ? current.space : space;
  const bay = d.spaces.find((s) => s.id === selectedSpace);
  const assigned =
    bay &&
    d.rentals.some(
      (r) => r.space === bay.id && ["active", "reserved"].includes(r.state),
    );
  const active = rows.filter((t) => t.entries[0].status !== "Resolved");
  const stay = d.rentals.find(
    (r) => r.id === (draft?.rental || current?.rental),
  );
  const next =
    status || (last?.status === "Resolved" ? "Open" : last?.status || "Open");
  async function read() {
    const records: Ticket[] = await call("reportRead");
    setRows(
      records.sort(
        (a, b) => rank(a) - rank(b) || b.entries[0].id - a.entries[0].id,
      ),
    );
  }
  async function run(work: () => Promise<void>) {
    if (busy) return;
    lock(true);
    fail("");
    try {
      await work();
    } catch (e) {
      fail((e as Error).message);
      window.scrollTo(0, 0);
    } finally {
      lock(false);
    }
  }
  useEffect(() => {
    void run(read);
  }, []);
  function open(n = 0) {
    pick(n);
    start(undefined);
    change("");
    view(undefined);
    fail("");
    window.scrollTo(0, 0);
  }
  function create(type: string, from: ReportSource = {}) {
    open();
    start(from);
    choose(type);
    spot(from.space || 0);
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    await run(async () => {
      const p: Input = {};
      for (const [key, value] of values)
        if (typeof value === "string" && value.trim()) p[key] = value.trim();
      const file = values.get("photo") as File;
      if (file?.size) p.photo = await compress(file);
      if (draft) {
        p.kind = kind;
        if (space) p.space = space;
        if (draft.check) p.inspection = draft.check;
        if (draft.parent) p.parent = draft.parent;
        if (draft.rental) p.rental = draft.rental;
      } else if (current && last) {
        p.id = current.id;
        p.revision = last.id;
        p.status = next;
        if (current.held && next === "Resolved") p.hold = "release";
      }
      const result = await call(draft ? "reportCreate" : "reportUpdate", p);
      open(result.id);
      await Promise.all([read(), reload()]);
    });
  }
  const visible = rows.filter((t) => {
    const e = t.entries[0];
    const text = [
      t.title,
      "#" + t.id,
      t.kind,
      locationName(t),
      customer(t),
      t.rental && confirmationNumber(t.rental),
      staff(e.assigned),
      e.status,
    ]
      .join(" ")
      .toLowerCase();
    return (
      text.includes(query.trim().toLowerCase()) &&
      (tab === "Resolved"
        ? e.status === "Resolved"
        : e.status !== "Resolved" &&
          (tab === "Active" ||
            tab === t.kind ||
            (tab === "Overdue" && late(e))))
    );
  });
  return (
    <div className="caseDesk">
      <div className="cashTabs">
        {draft || id ? (
          <button disabled={busy} onClick={() => open()}>
            <ArrowLeft size={16} /> All reports
          </button>
        ) : (
          <>
            <button
              disabled={busy}
              className="primary"
              onClick={() => create("Maintenance")}
            >
              New repair
            </button>
            <button disabled={busy} onClick={() => create("Incident")}>
              Report incident
            </button>
          </>
        )}
        <button
          disabled={busy}
          aria-label="Refresh reports"
          onClick={() =>
            run(async () => {
              await read();
              change("");
              await reload();
            })
          }
        >
          <RefreshCw size={16} />
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {!draft && !id && (
        <>
          <div className="caseMetrics">
            <div>
              <b>{active.length}</b> Active
            </div>
            <div>
              <b>{active.filter((t) => t.urgent).length}</b> Urgent
            </div>
            <div>
              <b>{active.filter((t) => t.held).length}</b> Spaces blocked
            </div>
          </div>
          <section>
            <div className="caseGrid">
              <label>
                Show
                <select value={tab} onChange={(e) => filter(e.target.value)}>
                  {[
                    "Active",
                    "Incident",
                    "Maintenance",
                    "Overdue",
                    "Resolved",
                  ].map((v) => (
                    <option key={v} value={v}>
                      {v === "Incident"
                        ? "Active incidents"
                        : v === "Maintenance"
                          ? "Active repairs"
                          : v}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Find a report
                <input
                  type="search"
                  placeholder="Space, customer, title or reference"
                  value={query}
                  onChange={(e) => search(e.target.value)}
                />
              </label>
            </div>
            {!visible.length && (
              <p role="status">
                {busy ? "Loading reports…" : "No matching reports."}
              </p>
            )}
            {visible.map((t) => {
              const e = t.entries[0];
              return (
                <button
                  key={t.id}
                  className="row caseRow"
                  onClick={() => open(t.id)}
                >
                  <span>
                    <small>
                      {t.kind} #{t.id} · {locationName(t)}
                    </small>
                    {t.title}
                  </span>
                  <span>
                    {staff(e.assigned)}
                    <small className={late(e) ? "attention" : ""}>
                      {e.due &&
                        (late(e) ? "Overdue " : "Due ") + calendarDate(e.due)}
                    </small>
                  </span>
                  <span>
                    {t.urgent && (
                      <strong className="attention">Urgent · </strong>
                    )}
                    {e.status}
                    {t.held && <small>Space blocked</small>}
                  </span>
                  <ChevronRight size={18} />
                </button>
              );
            })}
          </section>
        </>
      )}
      {id && !current && !busy ? (
        <p>Report unavailable. Refresh to try again.</p>
      ) : null}
      {current && last && (
        <section>
          <small>
            {current.kind} #{id} · {locationName(current)} ·{" "}
            {calendarDate(current.occurred)}
          </small>
          <h2>{current.title}</h2>
          <p>
            {current.urgent && <strong className="attention">Urgent · </strong>}
            {last.status} · {staff(last.assigned)}{" "}
            {last.due && " · Due " + calendarDate(last.due)}
          </p>
          {current.held && (
            <p className="holdNotice">
              <LockKeyhole size={16} /> Space {current.space} is blocked until
              the repair check.
            </p>
          )}
          {customer(current) && <p>Customer · {customer(current)}</p>}
          {stay && (
            <button onClick={() => show(stay)}>
              Open {confirmationNumber(stay.id)}
            </button>
          )}
          {current.inspection && current.observation && (
            <div className="caseNote">
              <strong>
                Inspection round {current.observation.round} ·{" "}
                {current.observation.seen} {current.observation.identifier}
              </strong>
              <small>
                {current.observation.source} ·{" "}
                {staff(current.observation.inspector)} ·{" "}
                {time(current.observation.recorded)}
              </small>
              <p>{current.observation.note}</p>
              {current.observation.attached &&
                (photo?.id === -current.inspection ? (
                  <>
                    <img src={photo.url} alt="Original inspection" />
                    <button onClick={() => view(undefined)}>Hide photo</button>
                  </>
                ) : (
                  <button
                    disabled={busy}
                    onClick={() =>
                      run(async () =>
                        view({
                          id: -current.inspection!,
                          url: await call("inspectionPhoto", {
                            id: current.inspection!,
                          }),
                        }),
                      )
                    }
                  >
                    View inspection photo
                  </button>
                ))}
            </div>
          )}
          {current.parent && (
            <button onClick={() => open(current.parent!)}>
              Incident #{current.parent}
            </button>
          )}
          {rows
            .filter((t) => t.parent === id)
            .map((t) => (
              <button key={t.id} onClick={() => open(t.id)}>
                Repair #{t.id} · {t.entries[0].status}
              </button>
            ))}
          {current.kind === "Incident" && (
            <button
              onClick={() =>
                create("Maintenance", {
                  space: current.space,
                  area: current.area,
                  parent: id,
                })
              }
            >
              Create linked repair
            </button>
          )}
          <h3>Activity</h3>
          {current.entries.map((e) => (
            <div key={e.id} className="caseNote">
              <strong>
                {e.status}
                {e.action === "block"
                  ? " · Space blocked"
                  : e.action === "release"
                    ? " · Repair verified, space reopened"
                    : ""}
              </strong>
              <small>
                {staff(e.actor)} · {time(e.created)} · Assigned to{" "}
                {staff(e.assigned)} {e.due && " · Due " + calendarDate(e.due)}
              </small>
              <p>{e.note}</p>
              {e.attached &&
                (photo?.id === e.id ? (
                  <>
                    <img src={photo.url} alt={"Attachment for report " + id} />
                    <button onClick={() => view(undefined)}>Hide photo</button>
                  </>
                ) : (
                  <button
                    disabled={busy}
                    onClick={() =>
                      run(async () =>
                        view({
                          id: e.id,
                          url: await call("reportPhoto", { id: e.id }),
                        }),
                      )
                    }
                  >
                    View photo
                  </button>
                ))}
            </div>
          ))}
        </section>
      )}
      {(draft || current) && (
        <section key={last?.id || "new"}>
          <form onSubmit={save}>
            <h2>
              {draft
                ? "New report"
                : last?.status === "Resolved"
                  ? "Reopen report"
                  : "Update report"}
            </h2>
            {draft ? (
              <>
                <div className="caseGrid">
                  <label>
                    Report type
                    <select
                      disabled={!!draft.parent}
                      value={kind}
                      onChange={(e) => choose(e.target.value)}
                    >
                      <option>Maintenance</option>
                      <option>Incident</option>
                    </select>
                  </label>
                  <label>
                    Date observed
                    <input
                      type="date"
                      required
                      name="occurred"
                      defaultValue={today()}
                      max={today()}
                    />
                  </label>
                  <label>
                    Location
                    <select
                      value={space}
                      disabled={!!draft.check}
                      onChange={(e) => spot(Number(e.target.value))}
                    >
                      <option value={0}>Common area</option>
                      {d.spaces.map((s) => (
                        <option key={s.id} value={s.id}>
                          Space {s.id}
                        </option>
                      ))}
                    </select>
                  </label>
                  {!space && (
                    <label>
                      Area
                      <select
                        name="area"
                        defaultValue={draft.area || ""}
                        required
                      >
                        <option value="">Choose area</option>
                        {areas.map((a) => (
                          <option key={a}>{a}</option>
                        ))}
                      </select>
                    </label>
                  )}
                  {stay ? (
                    <p>
                      {confirmationNumber(stay.id)} ·{" "}
                      {d.customers.find((c) => c.id === stay.customer)?.name}
                    </p>
                  ) : (
                    <label>
                      Customer (optional)
                      <select name="customer">
                        <option value="">No customer linked</option>
                        {d.customers.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name} · #{c.id}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>
                {draft.check && (
                  <small>Linked to inspection check #{draft.check}</small>
                )}
                {draft.parent && (
                  <small>Linked to incident #{draft.parent}</small>
                )}
                <label>
                  Title
                  <input required maxLength={100} name="title" />
                </label>
                <label>
                  <input type="checkbox" name="urgent" /> Urgent follow-up
                </label>
              </>
            ) : (
              last?.status !== "Resolved" && (
                <label>
                  Status
                  <select value={next} onChange={(e) => change(e.target.value)}>
                    {["Open", "In progress", "Awaiting check", "Resolved"].map(
                      (t) => (
                        <option key={t}>{t}</option>
                      ),
                    )}
                  </select>
                </label>
              )
            )}
            <label>
              {draft
                ? "Description"
                : next === "Resolved"
                  ? "Resolution"
                  : "Update notes"}
              <textarea name="note" rows={3} required maxLength={1500} />
            </label>
            <div className="caseGrid">
              <label>
                Assigned employee
                <select name="assigned" defaultValue={last?.assigned || ""}>
                  <option value="">Unassigned</option>
                  {d.employees
                    .filter((e) => e.role !== "disabled")
                    .map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.name}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                Follow-up date
                <input type="date" name="due" defaultValue={last?.due || ""} />
              </label>
            </div>
            <label>
              Optional photo
              <input name="photo" type="file" accept="image/*" />
            </label>
            <small>
              All approved employees can see these notes and photos.
            </small>
            {(current?.kind || kind) === "Maintenance" && bay && (
              <div className="holdNotice">
                {current?.held ? (
                  next === "Resolved" ? (
                    <label>
                      <input type="checkbox" required name="verified" /> I
                      checked the repair. Reopen space {bay.id} for booking.
                    </label>
                  ) : (
                    "Space remains blocked until verified and resolved."
                  )
                ) : bay.blocked ? (
                  "Already blocked · " + bay.blocked
                ) : assigned ? (
                  "Assigned space. Move the stay or reservation before blocking."
                ) : next !== "Resolved" ? (
                  <label>
                    <input type="checkbox" name="hold" value="block" /> Block
                    space {bay.id} for this repair
                  </label>
                ) : (
                  "Space availability will stay unchanged."
                )}
              </div>
            )}
            <button disabled={busy} className="primary">
              {busy
                ? "Saving…"
                : draft
                  ? "Save report"
                  : next === "Resolved" && current?.held
                    ? "Resolve and reopen space"
                    : last?.status === "Resolved"
                      ? "Reopen report"
                      : "Save update"}
            </button>
          </form>
        </section>
      )}
    </div>
  );
}
