import { useMemo, useRef, useState } from "react";
import { ChevronRight, FileUp } from "lucide-react";
import { money } from "./model";
import { sample, resume, type Packet } from "./occupancy";
import { sampleLinks, restore, type ReviewFile } from "./reconcile";
import { areas, summarize, readOpening, type Opening } from "./readiness";

const usd = (n: number | undefined) =>
  n === undefined ? "Not loaded" : money(n / 100);
type Props = {
  packet?: Packet;
  review?: ReviewFile;
  balances?: Opening[];
  dirty: boolean;
  go: (tab: number, key?: string) => void;
  load: (lot?: Packet, links?: ReviewFile, opening?: Opening[]) => void;
};

export function Readiness({
  packet,
  review,
  balances,
  dirty,
  go,
  load,
}: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [error, fail] = useState("");
  const [busy, wait] = useState(false);
  const [filter, choose] = useState("Discrepancies");
  const [area, scope] = useState(-1);
  const [query, search] = useState("");
  const ledger = useRef<HTMLElement>(null);
  const mixed =
    (packet && review && packet.fictional !== review.fictional) ||
    (!!balances && !review && packet?.fictional);
  const isDemo = packet?.fictional || review?.fictional;
  const report = useMemo(
    () => summarize(packet, review, balances),
    [packet, review, balances],
  );
  const dialog = useRef<HTMLDialogElement>(null);
  const [selected, select] = useState("");
  const folio = balances?.find((f) => f.id === selected);
  const evidence = report.checksById.get(selected);
  function inspect(id: string) {
    select(id);
    dialog.current?.showModal();
  }
  const { findings, unresolved, pending, missing } = report;
  const approved = findings.filter((x) => x.status === "Approved").length;
  const excluded = findings.filter((x) => x.status === "Excluded").length;
  const blocked = !!(
    mixed ||
    unresolved.length ||
    pending.length ||
    missing.length
  );
  const subset = findings.filter(
    (x) =>
      (area === -1 || area === x.tab) &&
      (filter === "All" ||
        filter === x.status ||
        (filter === "Discrepancies" &&
          ["Held", "Flagged"].includes(x.status))) &&
      [x.label, x.detail]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const empty = !packet && !review && !balances;
  function reset() {
    fail("");
    select("");
    choose("Discrepancies");
    scope(-1);
    search("");
  }
  function replace(lot?: Packet, links?: ReviewFile, opening?: Opening[]) {
    if (
      dirty &&
      (lot !== packet || links !== review) &&
      !confirm("Replace open reviews? Save any unsaved decisions first.")
    )
      return;
    load(lot, links, opening);
    reset();
  }
  async function open(files: File[]) {
    if (!files.length) return;
    wait(true);
    fail("");
    try {
      if (files.length > 3 || files.some((f) => f.size > 20000000))
        throw Error("Choose up to three review files under 20 MB each.");
      let lot: Packet | undefined,
        links: ReviewFile | undefined,
        opening: Opening[] | undefined;
      for (const file of files) {
        const raw = await file.text();
        const json = JSON.parse(raw);
        if (json?.format === "gt-occupancy-1" && !lot) lot = resume(raw);
        else if (json?.format === "gt-links-1" && !links) links = restore(raw);
        else if (json?.folios && !opening) opening = readOpening(json);
        else
          throw Error(
            "Choose one file of each type. Use the saved review JSONs and opening_folios.json.",
          );
      }
      const nextLot = lot || packet,
        nextLinks = links || review;
      if (
        (nextLot && nextLinks && nextLot.fictional !== nextLinks.fictional) ||
        (opening && (nextLinks?.fictional || nextLot?.fictional))
      )
        throw Error(
          "Clear the fictional example before opening private reviews.",
        );
      replace(
        nextLot,
        nextLinks,
        opening ||
          (links && (review || links.fictional) ? undefined : balances),
      );
    } catch (e) {
      fail(
        e instanceof SyntaxError
          ? "Open JSON review files, not CSV exports."
          : (e as Error).message,
      );
    } finally {
      wait(false);
    }
  }
  function example() {
    const lot = sample(),
      links = sampleLinks(),
      at = new Date().toISOString(),
      actor = "Demo Admin";
    lot.bays[1].stay = "0007";
    lot.bays[1].name = "Jamie Reed";
    lot.bays[1].truck = "DEMO-02";
    lot.checks = [
      {
        space: 2,
        observed: "Present",
        method: "Camera",
        plate: "DEMO-02",
        note: "",
        approved: true,
        actor,
        at,
      },
      {
        space: 5,
        observed: "Unsure",
        method: "Lot walk",
        plate: "",
        note: "Verify the stay ID with the driver",
        approved: false,
        actor,
        at,
      },
    ];
    links.log = [
      {
        key: "Customer 7",
        choice: "Primary",
        target: "",
        reason: "",
        actor,
        at,
      },
      {
        key: "Stay 7",
        choice: "Linked",
        target: "Customer 7",
        reason: "Verified name and phone",
        actor,
        at,
      },
      {
        key: "Payment 7",
        choice: "Matched",
        target: "Stay 7",
        reason: "Original card receipt verified",
        actor,
        at,
      },
      {
        key: "Payment 8",
        choice: "Held",
        target: "",
        reason: "Check possible duplicate with Square",
        actor,
        at,
      },
    ];
    const stay = links.records.find((x) => x.key === "Stay 7")!;
    stay.amount = "90";
    replace(lot, links, [
      {
        id: "0007",
        space: "2",
        row: 7,
        charge: 9000,
        paid: 6000,
        discount: 0,
        balance: 3000,
      },
    ]);
  }
  function focusRows(f: string, i = -1) {
    choose(f);
    scope(i);
    search("");
    requestAnimationFrame(() =>
      document.getElementById("review-queue")?.focus(),
    );
  }
  return (
    <div className="migration readiness">
      <section className="mcTop">
        <div>
          <h2>Migration readiness</h2>
          <p>Local review · No live imports</p>
        </div>
        <div className="mcActions">
          <input
            type="file"
            hidden
            accept=".json"
            multiple
            aria-label="Readiness files"
            ref={input}
            onChange={(e) => {
              void open(Array.from(e.target.files || []));
              e.target.value = "";
            }}
          />
          {empty ? (
            <button disabled={busy} onClick={example}>
              Try fictional data
            </button>
          ) : (
            <button disabled={busy} onClick={() => replace()}>
              Clear reviews
            </button>
          )}
          <button
            className="primary"
            disabled={busy}
            onClick={() => input.current?.click()}
          >
            <FileUp size={16} />
            {busy ? "Checking files…" : "Open review files"}
          </button>
        </div>
      </section>
      {error && (
        <p role="alert" className="mcIssue">
          {error}
        </p>
      )}
      {mixed ? (
        <p className="mcIssue">
          Fictional and private files cannot be combined. Clear reviews or close
          one of the reviews in its tab.
        </p>
      ) : (
        <>
          <section className="rdSummary">
            <div className="rdHeadline">
              <b>
                {isDemo ? "Fictional example · " : ""}
                {empty
                  ? "Waiting for review files"
                  : blocked
                    ? "Review incomplete"
                    : "Ready for final verification"}
              </b>
              <small>
                {dirty
                  ? "Unsaved decisions · Download the updated files from their review tabs."
                  : "Counts reflect the latest decision per source row, space or folio."}
              </small>
            </div>
            <div className="rdStats">
              {(
                [
                  ["Approved", approved],
                  ["Discrepancies", unresolved.length],
                  ["Pending", pending.length],
                  ["Excluded", excluded],
                ] as const
              ).map(([name, n]) => (
                <button
                  key={name}
                  disabled={empty}
                  onClick={() => focusRows(name)}
                >
                  <small>{name}</small>
                  <strong>{empty ? "—" : n}</strong>
                </button>
              ))}
            </div>
            {!!missing.length && (
              <p className="rdMissing">
                <b>Missing</b> · {missing.join(" · ")}
              </p>
            )}
            {empty && (
              <p>
                Open the saved occupancy and customer review JSONs together with{" "}
                <b>opening_folios.json</b>. You can also start in the other
                tabs. Use one export set throughout.
              </p>
            )}
          </section>
          <div className="rdGrid">
            <section>
              <h3>Review progress</h3>
              {areas.map((name, i) => {
                const list = findings.filter((x) => x.tab === i);
                const done = list.filter(
                  (x) => x.status === "Approved" || x.status === "Excluded",
                ).length;
                const flags = list.filter((x) =>
                  ["Held", "Flagged"].includes(x.status),
                ).length;
                return (
                  <button
                    className="rdArea"
                    key={name}
                    onClick={() =>
                      i === 3
                        ? ledger.current?.scrollIntoView({ block: "center" })
                        : go(i)
                    }
                  >
                    <span>
                      <b>{name}</b>
                      <small>
                        {!list.length
                          ? "Not loaded"
                          : done +
                            " of " +
                            list.length +
                            " resolved · " +
                            flags +
                            " flagged or held"}
                      </small>
                      <progress
                        aria-label={name + " progress"}
                        max={list.length || 1}
                        value={done}
                      />
                    </span>
                    <ChevronRight size={17} />
                  </button>
                );
              })}
            </section>
            <section className="rdMoney">
              <h3>Reviewed opening balances</h3>
              <strong>{usd(report.due)}</strong>
              <small>
                {balances
                  ? balances.length +
                    (balances.length === 1
                      ? " reviewed folio"
                      : " reviewed folios") +
                    " · Amount due"
                  : "Open the reviewed folio file to see amounts due."}
              </small>
              {balances && (
                <div className="rdSplit">
                  <div>
                    <span>Folio check</span>
                    <span>Due</span>
                    <span>Credit</span>
                  </div>
                  {(["approved", "unresolved"] as const).map((key) => {
                    const value = report.totals[key];
                    const ok = key === "approved";
                    return (
                      <button
                        key={key}
                        onClick={() =>
                          focusRows(ok ? "Approved" : "Discrepancies", 3)
                        }
                      >
                        <span>{ok ? "Approved" : "Unresolved"}</span>
                        <b>{usd(value.due)}</b>
                        <b>{usd(value.credit)}</b>
                      </button>
                    );
                  })}
                </div>
              )}
              <p>
                Matched receipts{" "}
                <b>
                  {usd(
                    review?.records.some((r) => r.kind === "Payment")
                      ? report.matched
                      : undefined,
                  )}
                </b>
              </p>
              <small>
                Amounts due include unresolved folios. Credits stay separate.
                Matched receipts are for comparison only.
              </small>
            </section>
          </div>
          {!empty && (
            <section id="review-queue" tabIndex={-1} aria-label="Review queue">
              <div className="mcTop">
                <h3>Review queue · {subset.length}</h3>
                <div className="mcActions">
                  <select
                    aria-label="Review status"
                    value={filter}
                    onChange={(e) => choose(e.target.value)}
                  >
                    {[
                      "Discrepancies",
                      "Approved",
                      "Pending",
                      "Excluded",
                      "All",
                    ].map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                  <select
                    aria-label="Review area"
                    value={area}
                    onChange={(e) => scope(+e.target.value)}
                  >
                    <option value={-1}>All areas</option>
                    {areas.map((a, i) => (
                      <option key={a} value={i}>
                        {a}
                      </option>
                    ))}
                  </select>
                  <input
                    type="search"
                    aria-label="Search readiness records"
                    placeholder="Name, space or ID"
                    value={query}
                    onChange={(e) => search(e.target.value)}
                  />
                </div>
              </div>
              <div className="rdQueue">
                {!subset.length && <p>No matching records in this view.</p>}
                {subset.map((x) => (
                  <button
                    key={x.tab + "-" + x.key}
                    onClick={() =>
                      x.tab === 3 && x.key.startsWith("Stay ")
                        ? go(1, x.key)
                        : x.tab === 3
                          ? inspect(x.key.slice("folio:".length))
                          : go(x.tab, x.key)
                    }
                  >
                    <span>
                      <b>
                        {x.tab === 3 ? "Folio · " : ""}
                        {x.label}
                      </b>
                      <small>{x.detail}</small>
                    </span>
                    <span className={"rd" + x.status}>{x.status}</span>
                    <ChevronRight size={16} />
                  </button>
                ))}
              </div>
            </section>
          )}
          <dialog
            className="rdEvidence"
            ref={dialog}
            aria-labelledby="folio-title"
            onClose={() => select("")}
          >
            <div className="mcTop">
              <h3 id="folio-title">Opening folio · {selected}</h3>
              <button onClick={() => dialog.current?.close()}>Close</button>
            </div>
            {folio && evidence && (
              <>
                <p>
                  Space {folio.space || "—"} · Register row {folio.row}
                </p>
                <p
                  className={
                    evidence.finding.status === "Flagged" ? "rdMissing" : ""
                  }
                >
                  <b>{evidence.finding.status}</b> · {evidence.finding.detail}
                </p>
                <dl>
                  {[
                    ["Agreed", usd(folio.charge)],
                    ["Discount", usd(folio.discount)],
                    ["Recorded paid", usd(folio.paid)],
                    [
                      folio.balance < 0 ? "Customer credit" : "Amount due",
                      usd(Math.abs(folio.balance)),
                    ],
                    [
                      "Matched receipts",
                      usd(
                        review?.records.some((r) => r.kind === "Payment")
                          ? evidence.matched
                          : undefined,
                      ),
                    ],
                  ].map(([label, value]) => (
                    <div key={label}>
                      <dt>{label}</dt>
                      <dd>{value}</dd>
                    </div>
                  ))}
                </dl>
                {folio.discountNote && <p>Discount · {folio.discountNote}</p>}
                <h3>Supporting records</h3>
                {!evidence.sources.length && (
                  <p>
                    Check the stay ID and load the matching customer and payment
                    review.
                  </p>
                )}
                <div className="rdQueue">
                  {evidence.sources.map((source) => (
                    <button
                      key={source.key}
                      onClick={() => go(source.tab, source.key)}
                    >
                      <span>
                        <b>{source.label}</b>
                        <small>
                          {source.status} · {source.detail}
                        </small>
                      </span>
                      <ChevronRight size={16} />
                    </button>
                  ))}
                </div>
              </>
            )}
          </dialog>
          <section ref={ledger}>
            <h3>Opening folios</h3>
            {balances ? (
              <div className="rdTable">
                <table>
                  <thead>
                    <tr>
                      {[
                        "Stay ID",
                        "Space",
                        "Check",
                        "Agreed",
                        "Discount",
                        "Paid",
                        "Balance",
                      ].map((x) => (
                        <th key={x}>{x}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {balances.map((f) => (
                      <tr key={f.id}>
                        <td>
                          <button onClick={() => inspect(f.id)}>{f.id}</button>
                        </td>
                        <td>{f.space}</td>
                        <td>{report.checksById.get(f.id)?.finding.status}</td>
                        <td>{usd(f.charge)}</td>
                        <td>{usd(f.discount)}</td>
                        <td>{usd(f.paid)}</td>
                        <td>{usd(f.balance)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <th colSpan={3}>Reviewed totals</th>
                      {(["charge", "discount", "paid"] as const).map(
                        (field) => (
                          <th key={field}>
                            {usd(
                              balances.reduce((sum, b) => sum + b[field], 0),
                            )}
                          </th>
                        ),
                      )}
                      <th>
                        {usd(report.due)} due
                        <br />
                        {usd(report.credit)} credit
                      </th>
                    </tr>
                  </tfoot>
                </table>
              </div>
            ) : (
              <p>
                No reviewed opening balances loaded. Missing or unpriced stays
                are excluded from totals.
              </p>
            )}
            <small>
              Verify the export dates, later payments and any unresolved stays
              before cutover. Readiness does not authorize a transfer.
            </small>
          </section>
        </>
      )}
    </div>
  );
}
