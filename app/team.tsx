import { useEffect, useState, type FormEvent } from "react";
import { UserPlus, ArrowLeft, History, Trash2 } from "lucide-react";
import {
  call,
  localTrial,
  day,
  time,
  confirmationNumber,
  type Data,
  type Rental,
} from "./model";
import { actions } from "./history";

type Employee = Data["employees"][number];
type Props = {
  d: Data;
  admin: boolean;
  reload: () => Promise<void>;
  show: (r: Rental) => void;
};
const roles: Record<string, string> = {
  admin: "Admin",
  manager: "Manager",
  staff: "Staff",
  disabled: "Disabled",
};
const permissions: Record<string, string> = {
  admin: "Manage employee access and map layout, plus all manager permissions.",
  manager:
    "Review team activity, record refunds and corrections, and backdate check-ins and checkouts, plus all staff permissions.",
  staff:
    "Handle reservations, payments, daily close, expenses, reports and CSV downloads, inspections and maintenance.",
  disabled: "No access to GT Parking. Previous activity stays on file.",
};
export const labels: Record<string, string> = {
  ...actions,
  closeDay: "Daily close",
  roundStart: "Inspection started",
  roundFinish: "Inspection finished",
  inspect: "Space checked",
  resolve: "Inspection issue resolved",
  caseUpdate: "Report activity",
};
export type EventRow = {
  ref: string;
  created: string;
  actor: string;
  employee: string;
  category: string;
  action: string;
  space?: string;
  rental?: string;
  summary?: string;
  reason?: string;
};
const blank = { id: "", name: "", role: "staff", version: 0 };

export function Team({ d, admin, reload, show }: Props) {
  const [invite, issued] = useState<{ code: string; email: string }>();
  const [activity, review] = useState(false);
  const [person, select] = useState("");
  const [query, search] = useState("");
  const [edit, change] = useState<Employee>();
  const [deleting, setDeleting] = useState(false);
  const [role, assign] = useState("staff");
  const [message, say] = useState("");
  const [error, fail] = useState("");
  const [busy, lock] = useState(false);
  const employees = d.employees
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name));
  const matching = employees.filter((e) =>
    (e.name + " " + e.role).toLowerCase().includes(query.trim().toLowerCase()),
  );
  function editor(e?: Employee) {
    issued(undefined);
    setDeleting(false);
    change(e);
    assign(e?.role || "staff");
    say("");
    fail("");
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!admin || busy || !edit) return;
    const form = new FormData(event.currentTarget);
    const name = String(form.get("name")).trim();
    const id = edit.id || String(form.get("id")).trim();
    lock(true);
    fail("");
    try {
      const create = localTrial && !edit.id;
      const result = await call(create ? "localInvite" : "employee", {
        ...(create ? { email: id } : {}),
        name,
        id,
        role,
        version: edit.version,
        reason: String(form.get("reason")).trim(),
      });
      await reload();
      editor();
      if (create) issued(result);
      search("");
      say(name + " · " + roles[role] + " access saved");
    } catch (e) {
      fail((e as Error).message);
    } finally {
      lock(false);
    }
  }
  async function removeEmployee(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!admin || busy || !deleting || !edit?.id || edit.id === d.me) return;
    const form = new FormData(event.currentTarget);
    lock(true);
    fail("");
    try {
      const result = await call("deleteEmployee", {
        id: edit.id,
        version: edit.version,
        reason: String(form.get("reason")).trim(),
        confirm: String(form.get("confirm")),
      });
      if (result?.deleted !== edit.id)
        throw Error("Refresh Team to check the account.");
      await reload();
      editor();
      search("");
      say(edit.name + " · Account ending " + edit.id.slice(-8) + " deleted");
    } catch (e) {
      fail((e as Error).message);
    } finally {
      lock(false);
    }
  }
  if (edit && admin) {
    const hasTransactions =
      d.payments.some((p) => p.employee === edit.id) ||
      d.expenses.some((e) => e.employee === edit.id) ||
      d.closes?.some((c) => c.employee === edit.id);
    const account =
      d.localTeam?.[edit.id] || "Account ending " + edit.id.slice(-8);
    if (deleting)
      return (
        <div className="team">
          <section>
            <h2>Delete {edit.name}?</h2>
            <p>
              {roles[edit.role]} · {account}
            </p>
            <p>
              This permanently deletes the employee and their login. The access
              log keeps a record of this change.
            </p>
            <form onSubmit={removeEmployee}>
              <label>
                Reason for deletion
                <input autoFocus required maxLength={300} name="reason" />
              </label>
              <label>
                <input
                  type="checkbox"
                  name="confirm"
                  value={edit.id}
                  required
                />{" "}
                Permanently delete {edit.name} · {account}
              </label>
              {error && <p role="alert">{error}</p>}
              <div className="links">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => editor(edit)}
                >
                  Cancel
                </button>
                <button
                  className="deleteEmployee"
                  disabled={busy || !!hasTransactions}
                >
                  {busy ? "Deleting…" : "Delete permanently"}
                </button>
              </div>
              {hasTransactions && (
                <p role="alert">
                  Transactions are on file. Disable access instead.
                </p>
              )}
            </form>
          </section>
        </div>
      );
    return (
      <div className="team">
        <button disabled={busy} onClick={() => editor()}>
          <ArrowLeft size={16} /> Employees
        </button>
        <section>
          <h2>{edit.id ? "Edit " + edit.name : "Grant employee access"}</h2>
          <form onSubmit={save}>
            {edit.id ? (
              <p>
                Current role · {roles[edit.role]}
                <small>Account {d.localTeam?.[edit.id] || edit.id}</small>
              </p>
            ) : localTrial ? (
              <label>
                Employee email
                <input name="id" required type="email" maxLength={254} />
              </label>
            ) : (
              <>
                <p>
                  Invite the employee through Supabase Auth first. Use their
                  individual account ID here.
                </p>
                <label>
                  Supabase Auth user UUID
                  <input
                    required
                    name="id"
                    pattern="[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}"
                  />
                </label>
              </>
            )}
            <label>
              Employee name
              <input
                name="name"
                required
                maxLength={90}
                defaultValue={edit.name}
              />
            </label>
            <label>
              Role
              <select value={role} onChange={(e) => assign(e.target.value)}>
                {Object.entries(roles)
                  .filter(([v]) => edit.id || v !== "disabled")
                  .map(([v, text]) => (
                    <option key={v} value={v}>
                      {text}
                    </option>
                  ))}
              </select>
            </label>
            <p className="teamHint">{permissions[role]}</p>
            <label>
              Reason for change
              <input required maxLength={300} name="reason" />
            </label>
            {role !== edit.role && role !== "staff" && (
              <label key={role}>
                <input type="checkbox" required />{" "}
                {role === "disabled"
                  ? "Confirm removal of app access"
                  : "Confirm " + roles[role] + " privileges"}
              </label>
            )}
            {error && <p role="alert">{error}</p>}
            <button className="primary" disabled={busy}>
              {busy
                ? "Saving…"
                : role === "disabled"
                  ? "Disable access"
                  : "Save access"}
            </button>
          </form>
          {localTrial && edit.id && edit.role !== "disabled" && (
            <button
              disabled={busy}
              onClick={async () => {
                if (
                  !confirm(
                    "Sign out " +
                      edit.name +
                      " and replace their password with a one-time activation code?",
                  )
                )
                  return;
                lock(true);
                try {
                  const result = await call("localReset", { id: edit.id });
                  editor();
                  issued(result);
                } catch (e) {
                  fail((e as Error).message);
                } finally {
                  lock(false);
                }
              }}
            >
              Reset password
            </button>
          )}
        </section>
        {edit.id && edit.id !== d.me && (
          <section>
            <h2>Delete employee</h2>
            {hasTransactions ? (
              <p>
                This employee has transactions on file. Use the Disabled role to
                remove access and keep their history.
              </p>
            ) : (
              <>
                <p>
                  Only accounts with no transactions or linked work can be
                  deleted.
                </p>
                <button
                  className="deleteEmployee"
                  disabled={busy}
                  onClick={() => {
                    fail("");
                    setDeleting(true);
                  }}
                >
                  <Trash2 size={16} /> Delete employee…
                </button>
              </>
            )}
          </section>
        )}
      </div>
    );
  }
  return (
    <div className="team">
      <div className="cashTabs">
        <button aria-pressed={!activity} onClick={() => review(false)}>
          Employees
        </button>
        <button
          aria-pressed={activity}
          onClick={() => {
            select("");
            review(true);
          }}
        >
          Activity
        </button>
        {admin && (
          <button
            className="primary"
            onClick={() => {
              review(false);
              editor(blank);
            }}
          >
            <UserPlus size={17} /> Grant access
          </button>
        )}
      </div>
      {message && <p role="status">{message}</p>}
      {invite && (
        <section role="status">
          <h2>Activate {invite.email}</h2>
          <p>
            Give this code privately to the employee. Choose Activate account on
            the sign-in screen within 30 minutes.
          </p>
          <code style={{ overflowWrap: "anywhere", userSelect: "all" }}>
            {invite.code}
          </code>{" "}
          <button onClick={() => issued(undefined)}>Hide code</button>
        </section>
      )}
      {activity ? (
        <Activity
          d={d}
          employees={employees}
          admin={admin}
          initial={person}
          show={show}
        />
      ) : (
        <>
          <section>
            <div className="rangeBar">
              <h2>
                {
                  employees.filter(
                    (e) =>
                      e.role !== "disabled" &&
                      (!localTrial || d.localTeam?.[e.id] !== undefined),
                  ).length
                }{" "}
                active employees
              </h2>
              <label>
                Find an employee
                <input
                  type="search"
                  placeholder="Name or role"
                  value={query}
                  onChange={(e) => search(e.target.value)}
                />
              </label>
            </div>
            {matching.map((e) => (
              <div key={e.id} className="member">
                <div>
                  <strong>
                    {e.name}
                    {e.id === d.me && " · You"}
                  </strong>
                  <small>
                    {d.localTeam?.[e.id] || "Account ending " + e.id.slice(-8)}
                  </small>
                </div>
                <b className={"teamRole " + e.role}>
                  {localTrial && d.localTeam?.[e.id] === undefined
                    ? "History only"
                    : roles[e.role]}
                </b>
                <div>
                  <button
                    aria-label={"Activity for " + e.name}
                    onClick={() => {
                      select(e.id);
                      review(true);
                    }}
                  >
                    <History size={16} /> Activity
                  </button>
                  {admin &&
                    e.id !== d.me &&
                    (!localTrial || d.localTeam?.[e.id] !== undefined) && (
                      <button
                        aria-label={"Edit " + e.name}
                        onClick={() => editor(e)}
                      >
                        Edit access
                      </button>
                    )}
                </div>
              </div>
            ))}
            {!matching.length && <p>No matching employees.</p>}
          </section>
          <section>
            <h2>Role permissions</h2>
            {["staff", "manager", "admin"].map((k) => (
              <div className="roleDescription" key={k}>
                <b>{roles[k]}</b>
                <span>{permissions[k]}</span>
              </div>
            ))}
            <small>
              Only admins can review access changes. Employees cannot change
              their own access.
            </small>
          </section>
        </>
      )}
    </div>
  );
}
function Activity({
  d,
  employees,
  admin,
  initial,
  show,
}: {
  d: Data;
  employees: Employee[];
  admin: boolean;
  initial: string;
  show: Props["show"];
}) {
  const today = day(new Date());
  const [filters, set] = useState({
    employee: initial,
    category: "",
    from: today.slice(0, 8) + "01",
    to: today,
    offset: 0,
  });
  const [data, display] = useState<{ total: number; rows: EventRow[] }>();
  const [error, fail] = useState("");
  function update(change: Partial<typeof filters>) {
    set({ ...filters, offset: 0, ...change });
  }
  useEffect(() => {
    let live = true;
    display(undefined);
    fail("");
    if (!filters.from || !filters.to || filters.to < filters.from) {
      fail("Choose a valid date range.");
      return;
    }
    // Everyone sends no employee; a blank id is not a valid uuid in the database.
    const { employee, ...everyone } = filters;
    call("teamActivity", employee ? filters : everyone)
      .then((result) => {
        if (live) display(result);
      })
      .catch((e) => {
        if (live) fail(e.message);
      });
    return () => {
      live = false;
    };
  }, [filters, d]);
  return (
    <section>
      <h2>Employee activity</h2>
      <div className="rangeBar">
        <label>
          Employee
          <select
            value={filters.employee}
            onChange={(e) => update({ employee: e.target.value })}
          >
            <option value="">Everyone</option>
            {employees.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name} · {e.id.slice(-6)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Category
          <select
            value={filters.category}
            onChange={(e) => update({ category: e.target.value })}
          >
            <option value="">All actions</option>
            {[
              "Front desk",
              "Payments",
              "Customers",
              "Lot",
              ...(admin ? ["Access"] : []),
            ].map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </label>
        <label>
          From
          <input
            type="date"
            value={filters.from}
            onChange={(e) => update({ from: e.target.value })}
          />
        </label>
        <label>
          Through
          <input
            type="date"
            value={filters.to}
            onChange={(e) => update({ to: e.target.value })}
          />
        </label>
      </div>
      <small>
        Eastern time · Up to 366 days per search.
        {admin && " The employee filter includes changes made to that account."}
      </small>
      {error ? (
        <p role="alert">{error}</p>
      ) : data ? (
        <>
          <p role="status">
            {data.total
              ? filters.offset +
                1 +
                "–" +
                (filters.offset + data.rows.length) +
                " of " +
                data.total +
                " actions"
              : "No activity in this range."}
          </p>
          {data.rows.map((event) => {
            const r = d.rentals.find((a) => a.id === Number(event.rental));
            return (
              <div key={event.ref} className="teamEvent">
                <div>
                  <strong>{event.actor}</strong>
                  <small>{time(event.created)}</small>
                </div>
                <div>
                  <b>{labels[event.action] || event.action}</b>
                  {event.space && " · Space " + event.space}
                  {event.summary && <small>{event.summary}</small>}
                  {event.reason && <p>{event.reason}</p>}
                </div>
                {r && (
                  <button onClick={() => show(r)}>
                    {confirmationNumber(r.id)}
                  </button>
                )}
              </div>
            );
          })}
          {data.total > 50 && (
            <div className="cashTabs">
              <button
                disabled={!filters.offset}
                onClick={() => update({ offset: filters.offset - 50 })}
              >
                Previous
              </button>
              <button
                disabled={filters.offset + 50 >= data.total}
                onClick={() => update({ offset: filters.offset + 50 })}
              >
                Next
              </button>
            </div>
          )}
        </>
      ) : (
        <p role="status">Loading activity…</p>
      )}
    </section>
  );
}
