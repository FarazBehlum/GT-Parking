import { useEffect, useRef, useState } from "react";
import { FileUp, Download, ChevronRight } from "lucide-react";
import { money, time } from "./model";
import {
  cents,
  decisions,
  evidence,
  exactTargets,
  isBill,
  parseFiles,
  possibleDuplicates,
  restore,
  sampleLinks,
  validate,
  warnings,
  type SourceRow,
  type ReviewFile,
  type Decision,
  type Choice,
} from "./reconcile";

const title = (r: SourceRow) =>
  r.name || r.company || r.ref || r.truck || "No name";
const label = (r: SourceRow) =>
  [r.key, r.ref, title(r), r.space && "#" + r.space]
    .filter(Boolean)
    .join(" · ");
const dollars = (n: number) => money(n / 100);
const textMatch = (r: SourceRow, q: string) =>
  Object.values(r).join(" ").toLowerCase().includes(q.trim().toLowerCase());
function Card({ r }: { r: SourceRow }) {
  return (
    <div className="mcSource">
      <small>
        {r.key}
        {r.ref && " · ID " + r.ref}
        {r.space && " · Space " + r.space}
      </small>
      <b>{title(r)}</b>
      {r.company && r.name && <p>{r.company}</p>}
      {(r.phone || r.email) && (
        <p>{[r.phone, r.email].filter(Boolean).join(" · ")}</p>
      )}
      {(r.truck || r.trailer) && (
        <p>
          Truck {r.truck || "—"} · Trailer {r.trailer || "—"}
        </p>
      )}
      <small>{[r.start, r.end, r.status].filter(Boolean).join(" · ")}</small>
      {r.kind === "Payment" ? (
        <p>
          {r.amount || "Amount missing"} · {r.method || "No method"} ·{" "}
          {r.staff || "No employee"}
        </p>
      ) : (
        <>
          {r.amount && (
            <p>
              {r.kind === "Monthly" ? "Monthly rate" : "Charge"} {r.amount}
            </p>
          )}
          {r.paid && <small>Recorded paid {r.paid}</small>}
          {cents(r.prior) > 0 && (
            <small>Previously recorded {r.prior} · Do not post again</small>
          )}
        </>
      )}
    </div>
  );
}

export function LinkReview({
  file,
  set,
  dirty,
  mark,
  jump,
  actor,
  visible,
  payments,
}: {
  actor: string;
  visible: boolean;
  payments: boolean;
  file?: ReviewFile;
  set: (f?: ReviewFile) => void;
  dirty: boolean;
  mark: (v: boolean) => void;
  jump: string;
}) {
  const [query, search] = useState("");
  const [filter, show] = useState("All records");
  const [selected, pick] = useState("");
  const [error, fail] = useState("");
  const [notice, say] = useState("");
  const [busy, loading] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const detail = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!dirty) return;
    const leave = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener("beforeunload", leave);
    return () => window.removeEventListener("beforeunload", leave);
  }, [dirty]);
  useEffect(() => {
    search("");
    show("All records");
    pick(jump);
    if (jump)
      requestAnimationFrame(() =>
        detail.current?.scrollIntoView({ block: "center" }),
      );
    say("");
  }, [payments, jump]);
  if (!visible) return null;
  function replace(next?: ReviewFile) {
    if (
      dirty &&
      !confirm("Discard recorded decisions since the last download?")
    )
      return;
    set(next);
    mark(false);
    search("");
    pick("");
    show("All records");
    fail("");
    say("");
  }
  async function upload(files: File[]) {
    if (!files.length) return;
    loading(true);
    fail("");
    try {
      if (files.reduce((n, f) => n + f.size, 0) > 20000000)
        throw Error("Choose files totaling less than 20 MB.");
      const texts = await Promise.all(files.map((f) => f.text()));
      replace(
        files.length === 1 && files[0].name.toLowerCase().endsWith(".json")
          ? restore(texts[0])
          : parseFiles(texts),
      );
    } catch (e) {
      fail((e as Error).message);
    } finally {
      loading(false);
    }
  }
  function download() {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(file)], { type: "application/json" }),
    );
    a.download =
      "GT-links-" +
      (file?.fictional ? "fictional-" : "") +
      new Date().toISOString().replace(/[:.]/g, "-") +
      ".json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    mark(false);
    say("Download requested. Verify the private file before closing.");
  }
  const records = file?.records || [];
  const latest = decisions(file?.log || []);
  const people = records.filter((x) => x.kind !== "Payment");
  const receipts = records.filter((x) => x.kind === "Payment");
  const queue = payments ? receipts : people;
  const choice = (x: SourceRow) => latest.get(x.key)?.choice || "Pending";
  const alerts = (r: SourceRow) =>
    payments
      ? warnings(r, exactTargets(r, records)[0], records).length > 0
      : people.some((x) => r !== x && evidence(x, r).length > 0);
  const shown = queue.filter(
    (r) =>
      textMatch(r, query) &&
      (filter === "All records" ||
        filter === choice(r) ||
        (filter === "Review flags" && alerts(r))),
  );
  const current = shown.find((x) => x.key === selected) || shown[0];
  const matched = receipts.filter((x) => choice(x) === "Matched");
  const total = matched.reduce((n, r) => n + cents(r.amount), 0);
  const count = (status: string) =>
    queue.filter((x) => choice(x) === status).length;
  return (
    <div className="migration mcLinks">
      <section className="mcTop">
        <div>
          <h2>{payments ? "Historical payments" : "Customer identity"}</h2>
          <p>
            One private review for both tabs. No accounts, bookings or receipts
            will be created.
          </p>
        </div>
        {file ? (
          <div className="mcActions">
            <button onClick={() => replace()}>Close review</button>
            <button className="primary" onClick={download}>
              <Download size={17} />
              Save review file
            </button>
          </div>
        ) : (
          <div className="mcActions">
            <input
              type="file"
              hidden
              multiple
              aria-label="Customer and payment files"
              ref={input}
              accept=".csv,.json"
              onChange={(e) => {
                void upload(Array.from(e.target.files || []));
                e.target.value = "";
              }}
            />
            <button
              className="primary"
              disabled={busy}
              onClick={() => input.current?.click()}
            >
              <FileUp size={17} />
              Open CSVs or review
            </button>
            <button disabled={busy} onClick={() => replace(sampleLinks())}>
              Try fictional data
            </button>
          </div>
        )}
      </section>
      {error && <p role="alert">{error}</p>}
      {!file ? (
        <section className="mcIntro">
          <h3>Start with the same set of exports</h3>
          <p>
            Select{" "}
            <b>
              Customers, Parking Spots, Reservations, Monthly Customers and
              Payments
            </b>{" "}
            CSVs together, or open a previously saved links JSON. You can review
            fewer sheets, but only loaded stays and reservations are available
            for matching.
          </p>
          <p>
            Choose a primary customer record before linking related rows. Review
            each receipt once, even when it appears in other totals. Use a hold
            when the evidence is incomplete.
          </p>
          <p>
            File contents stay in this browser tab. Download your private review
            before refreshing or signing out. The physical occupancy checklist
            has its own file.
          </p>
        </section>
      ) : (
        <>
          <section className="mcProgress">
            <div>
              <b>
                {file.fictional ? "Fictional walkthrough" : "Private files"}
              </b>
              <small>
                {people.length} identity rows · {receipts.length} payment rows
              </small>
            </div>
            <div>
              <b>
                {queue.length - count("Pending")} of {queue.length} reviewed
              </b>
              <small>
                {count("Held")} held ·{" "}
                {payments
                  ? count("Duplicate") + " duplicates"
                  : count("Linked") + " linked"}
              </small>
            </div>
            <div>
              <b>{dollars(total)} matched</b>
              <small>
                {matched.length} {matched.length === 1 ? "receipt" : "receipts"}{" "}
                · No postings
              </small>
            </div>
            <b>{dirty ? "Unsaved decisions" : "Local review"}</b>
          </section>
          <p role="status">{notice}</p>
          <div className="mcGrid">
            <section className="mcList">
              <div className="mcTools">
                <label>
                  Search records
                  <input
                    type="search"
                    placeholder="Name, phone, ID or plate"
                    value={query}
                    onChange={(e) => search(e.target.value)}
                  />
                </label>
                <label>
                  Show
                  <select value={filter} onChange={(e) => show(e.target.value)}>
                    {[
                      "All records",
                      "Pending",
                      "Review flags",
                      "Held",
                      ...(payments
                        ? ["Matched", "Duplicate"]
                        : ["Primary", "Linked"]),
                    ].map((f) => (
                      <option key={f}>{f}</option>
                    ))}
                  </select>
                </label>
              </div>
              <small>
                {shown.length} records ·{" "}
                {payments
                  ? "Receipt amounts only"
                  : "Suggestions require confirmation"}
              </small>
              <div className="mcRows">
                {shown.map((r) => (
                  <button
                    key={r.key}
                    className="mcRow"
                    aria-pressed={r === current}
                    onClick={() => {
                      pick(r.key);
                      detail.current?.focus({ preventScroll: true });
                      if (innerWidth <= 1100)
                        detail.current?.scrollIntoView({ block: "center" });
                    }}
                  >
                    <span>
                      {r.key} {r.ref && " · " + r.ref}
                      <b>{title(r)}</b>
                      <small>
                        {payments
                          ? [r.amount, r.method, r.start]
                              .filter(Boolean)
                              .join(" · ")
                          : r.phone ||
                            r.company ||
                            r.truck ||
                            r.email ||
                            "No contact details"}
                      </small>
                    </span>
                    <span data-status={choice(r)}>{choice(r)}</span>
                    <ChevronRight size={16} />
                  </button>
                ))}
                {!shown.length && (
                  <p>
                    {queue.length
                      ? "No matches. Change your filter or search."
                      : "No records for this tab. Open the relevant CSVs together."}
                  </p>
                )}
              </div>
            </section>
            <section className="mcDetail">
              <h3 ref={detail} tabIndex={-1}>
                {current?.key || "Review details"}
              </h3>
              {current && (
                <Resolve
                  key={current.key + "-" + file.log.length}
                  row={current}
                  file={file}
                  actor={actor}
                  save={(d) => {
                    set({ ...file, log: [...file.log, d] });
                    mark(true);
                    say(
                      d.key +
                        " · " +
                        d.choice +
                        (d.target ? " to " + d.target : "") +
                        ". Save the review file to keep this decision.",
                    );
                  }}
                />
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}

function Resolve({
  row: r,
  file,
  actor,
  save,
}: {
  row: SourceRow;
  file: ReviewFile;
  actor: string;
  save: (d: Decision) => void;
}) {
  const rows = file.records,
    latest = decisions(file.log);
  const payment = r.kind === "Payment";
  const history = file.log.filter((x) => x.key === r.key);
  const last = history.at(-1);
  const candidates = payment
    ? exactTargets(r, rows)
    : rows.filter(
        (x) => x !== r && x.kind !== "Payment" && evidence(r, x).length,
      );
  const duplicates = payment ? possibleDuplicates(r, rows) : [];
  const [target, choose] = useState(
    last?.target ||
      (payment && candidates.length === 1 ? candidates[0].key : ""),
  );
  const [reason, explain] = useState("");
  const [verified, verify] = useState(false);
  const other = rows.find((x) => x.key === target);
  const duplicate = other?.kind === "Payment";
  const options = rows.filter((x) =>
    payment
      ? (isBill(x) && x.ref) ||
        (x.kind === "Payment" &&
          x !== r &&
          latest.get(x.key)?.choice === "Matched" &&
          cents(x.amount) === cents(r.amount))
      : x !== r && latest.get(x.key)?.choice === "Primary",
  );
  const priorLinks = [...latest.values()].filter((x) => x.target === r.key);
  const entry = (choice: Choice): Decision => ({
    key: r.key,
    actor,
    at: new Date().toISOString(),
    choice,
    target: ["Held", "Primary"].includes(choice) ? "" : target,
    reason: reason.trim(),
  });
  function action(choice: Choice, name: string, confirm = false) {
    const enabled =
      validate(rows, latest, entry(choice)) && (!confirm || verified);
    return (
      <button
        type="button"
        className={confirm ? "primary" : ""}
        disabled={!enabled}
        onClick={() => save(entry(choice))}
      >
        {name}
      </button>
    );
  }
  const issues = payment ? warnings(r, other, rows) : [];
  const profile = other && latest.get(other.key);
  const primary =
    profile?.choice === "Linked"
      ? rows.find((x) => x.key === profile.target)
      : undefined;
  const others = other
    ? rows.filter(
        (x) =>
          x !== r &&
          latest.get(x.key)?.choice === "Matched" &&
          latest.get(x.key)?.target === other.key,
      )
    : [];
  const linked = others.reduce((n, x) => n + cents(x.amount), 0);
  const over =
    other &&
    isBill(other) &&
    !!other.amount &&
    linked + cents(r.amount) > cents(other.amount);
  if (payment && over) issues.push("Linked total exceeds the source charge");
  function select(key: string) {
    choose(key);
    verify(false);
    explain("");
  }
  return (
    <>
      <Card r={r} />
      {last && (
        <details>
          <summary>
            {last.choice} {last.target && " · " + last.target} · History
          </summary>
          {history
            .slice()
            .reverse()
            .map((h, i) => (
              <p key={i}>
                <b>
                  {h.choice} {h.target}
                </b>
                <small>
                  {h.actor} · {time(h.at)} ET
                </small>
                {h.reason}
              </p>
            ))}
        </details>
      )}
      {priorLinks.length > 0 && (
        <p>
          Referenced by {priorLinks.map((x) => x.key).join(", ")}. Review those
          links before removing this decision.
        </p>
      )}
      {!!issues.length && <p className="mcIssue">{issues.join(" · ")}</p>}
      {payment &&
        !!r.ref &&
        rows
          .filter((x) => x.kind === "Snapshot" && x.ref === r.ref)
          .map((x) => (
            <small key={x.key}>Snapshot evidence only · {label(x)}</small>
          ))}
      {!!duplicates.length && (
        <div>
          <b>Possible duplicate payments</b>
          {duplicates.map((x) => (
            <p key={x.key}>
              {x.key} · {x.start} · {x.method} · {x.amount} ·{" "}
              {x.space ? "Space " + x.space : "Unassigned"} ·{" "}
              {latest.get(x.key)?.choice || "Pending"}
            </p>
          ))}
          <small>
            Verify separate charges. To exclude a duplicate, match the retained
            receipt first.
          </small>
        </div>
      )}
      <div>
        <b>
          {payment ? "Exact ID candidates" : "Possible customer matches"} ·{" "}
          {candidates.length}
        </b>
        {!payment && (
          <small>
            Mark the best customer record as primary, then link other rows to
            it. Shared contact details alone do not establish identity.
          </small>
        )}
        {candidates.map((x) => (
          <button
            key={x.key}
            className="linkHint"
            aria-pressed={x === other}
            onClick={() => select(x.key)}
          >
            {label(x)}
            <small>
              {payment ? "Exact ID" : evidence(r, x).join(" · ")} ·{" "}
              {latest.get(x.key)?.choice || "Pending"}
            </small>
          </button>
        ))}
      </div>
      <label>
        {payment
          ? "Stay, reservation or retained receipt"
          : "Primary customer record"}
        <select
          value={options.includes(other!) ? target : ""}
          onChange={(e) => select(e.target.value)}
        >
          <option value="">Choose a record</option>
          {options.map((x) => (
            <option value={x.key} key={x.key}>
              {label(x)}
            </option>
          ))}
        </select>
      </label>
      {other && (
        <>
          <Card r={other} />
          {payment && primary && (
            <small>Verified customer · {label(primary)}</small>
          )}
          {!payment && latest.get(other.key)?.choice !== "Primary" && (
            <small>
              Review {other.key} and mark it primary before linking here.
            </small>
          )}
          {payment && !duplicate && (
            <small>
              Other matched receipts {dollars(linked)} · With this receipt{" "}
              {dollars(linked + cents(r.amount))}. Never add previous payments
              again.
            </small>
          )}
        </>
      )}
      <label>
        Review reason
        <textarea
          rows={2}
          maxLength={500}
          value={reason}
          onChange={(e) => explain(e.target.value)}
          placeholder="Required for holds, links and exceptions"
        />
      </label>
      {other && (
        <label className="linkConfirm">
          <input
            type="checkbox"
            checked={verified}
            onChange={(e) => verify(e.target.checked)}
          />
          {payment
            ? duplicate
              ? "I verified both rows are the same receipt"
              : "I verified this payment and its destination"
            : "I verified both records belong to the same customer"}
        </label>
      )}
      <div className="mcActions">
        {!payment && action("Primary", "Keep as primary")}
        {action("Held", "Place on hold")}
        {payment
          ? duplicate
            ? action("Duplicate", "Exclude duplicate", true)
            : action("Matched", "Confirm match", true)
          : action("Linked", "Confirm link", true)}
      </div>
    </>
  );
}
