import { useEffect, useRef, useState } from "react";
import { Download, FileUp, ClipboardCheck, ChevronRight } from "lucide-react";
import { time } from "./model";
import {
  sample,
  parseSnapshot,
  resume,
  methods,
  sightings,
  concerns,
  validDecision,
  type Packet,
  type Check,
  type Bay,
} from "./occupancy";

import { Readiness } from "./readiness-view";
import type { ReviewFile } from "./reconcile";
import type { Opening } from "./readiness";
import { LinkReview } from "./link-review";
export function MigrationCenter({
  actor,
  visible,
}: {
  actor: string;
  visible: boolean;
}) {
  const [tab, select] = useState(0);
  const [packet, setPacket] = useState<Packet>();
  const [links, setLinks] = useState<ReviewFile>();
  const [balances, setBalances] = useState<Opening[]>();
  const [lotDirty, markLot] = useState(false);
  const [linkDirty, markLinks] = useState(false);
  const [jump, focus] = useState("");
  const [version, reset] = useState(0);
  function go(i: number, key = "") {
    focus(key);
    select(i);
  }

  return (
    <>
      {visible && (
        <div className="linkTabs" role="group" aria-label="Migration workflow">
          {[
            "Physical occupancy",
            "Customers & duplicates",
            "Payment matching",
            "Readiness",
          ].map((name, i) => (
            <button key={name} aria-pressed={i === tab} onClick={() => go(i)}>
              {name}
            </button>
          ))}
        </div>
      )}
      {visible && tab === 3 && (
        <Readiness
          packet={packet}
          review={links}
          balances={balances}
          dirty={lotDirty || linkDirty}
          go={go}
          load={(lot, rows, folios) => {
            setPacket(lot);
            setLinks(rows);
            setBalances(folios);
            if (packet !== lot) markLot(false);
            if (links !== rows) markLinks(false);
            reset((n) => n + 1);
          }}
        />
      )}
      <Occupancy
        key={"lot" + version}
        actor={actor}
        visible={visible && tab === 0}
        packet={packet}
        set={setPacket}
        dirty={lotDirty}
        mark={markLot}
        jump={tab === 0 ? jump : ""}
      />
      <LinkReview
        actor={actor}
        key={"links" + version}
        visible={visible && (tab === 1 || tab === 2)}
        file={links}
        set={(next) => {
          if (links?.records !== next?.records && (links || next?.fictional))
            setBalances(undefined);
          setLinks(next);
        }}
        dirty={linkDirty}
        mark={markLinks}
        jump={tab === 1 || tab === 2 ? jump : ""}
        payments={tab === 2}
      />
    </>
  );
}
function Occupancy({
  actor,
  visible,
  packet,
  set,
  dirty,
  mark,
  jump,
}: {
  actor: string;
  visible: boolean;
  packet?: Packet;
  set: (p?: Packet) => void;
  dirty: boolean;
  mark: (v: boolean) => void;
  jump: string;
}) {
  const [error, fail] = useState("");
  const [filter, filterBy] = useState("All spaces");
  const [query, search] = useState("");
  const [id, select] = useState(0);
  const [notice, say] = useState("");
  const [loading, busy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const review = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (jump) {
      filterBy("All spaces");
      search("");
      select(Number(jump));
      requestAnimationFrame(() =>
        review.current?.scrollIntoView({ block: "center" }),
      );
    }
  }, [jump]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  function replace(next?: Packet) {
    if (dirty && !window.confirm("Discard changes since the last download?"))
      return;
    set(next);
    mark(false);
    select(0);
    search("");
    filterBy("All spaces");
    fail("");
    say("");
  }
  async function open(f: File) {
    busy(true);
    fail("");
    try {
      if (f.size > 5_000_000) throw Error("Choose a review or CSV under 5 MB.");
      const text = await f.text();
      replace(
        f.name.toLowerCase().endsWith(".json")
          ? resume(text)
          : parseSnapshot(text),
      );
    } catch (e) {
      fail((e as Error).message);
    } finally {
      busy(false);
    }
  }
  function download() {
    if (!packet) return;
    const link = document.createElement("a");
    link.href = URL.createObjectURL(
      new Blob([JSON.stringify(packet, null, 2)], { type: "application/json" }),
    );
    link.download =
      "GT-" +
      (packet.fictional ? "fictional-" : "") +
      "occupancy-" +
      new Date().toISOString().replace(/[:.]/g, "-") +
      ".json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    mark(false);
    say(
      "Download requested. Keep the file private and verify it before closing.",
    );
  }
  if (!visible) return null;
  const latest = new Map(packet?.checks.map((c) => [c.space, c]));
  const approved = [...latest.values()].filter((c) => c.approved).length;
  const held = latest.size - approved;
  const current = packet?.bays[id - 1];
  const status = (b: Bay) =>
    !latest.has(b.space)
      ? "Unchecked"
      : latest.get(b.space)?.approved
        ? "Approved"
        : "On hold";
  const options = [
    "All spaces",
    "Unchecked",
    "On hold",
    "Approved",
    "Listed occupied",
    "Source issues",
  ];
  const matches = (b: Bay) =>
    filter === "All spaces" ||
    status(b) === filter ||
    (filter === "Listed occupied" && b.occupied) ||
    (filter === "Source issues" && b.flags.length);
  const shown =
    packet?.bays.filter(
      (b) =>
        matches(b) &&
        (!query.trim() ||
          [
            String(b.space),
            b.name,
            b.truck,
            b.trailer,
            b.stay,
            latest.get(b.space)?.plate || "",
          ].some((x) => x.toLowerCase().includes(query.trim().toLowerCase()))),
    ) || [];
  function choose(n: number) {
    select(n);
    requestAnimationFrame(() => {
      review.current?.focus({ preventScroll: true });
      document
        .querySelector('.mcRow[aria-pressed="true"]')
        ?.scrollIntoView({ block: "nearest" });
      if (innerWidth <= 1100)
        review.current?.scrollIntoView({ block: "center" });
    });
  }
  return (
    <div className="migration">
      <section className="mcTop">
        <div>
          <h2>Physical occupancy</h2>
          <p>
            Local review only · No changes to stays, availability or payments.
          </p>
        </div>
        {!packet ? (
          <>
            <input
              ref={file}
              hidden
              type="file"
              accept=".csv,.json"
              aria-label="Occupancy file"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void open(f);
                e.target.value = "";
              }}
            />
            <div className="mcActions">
              <button
                disabled={loading}
                className="primary"
                onClick={() => file.current?.click()}
              >
                <FileUp size={17} />{" "}
                {loading ? "Reading…" : "Open CSV or review"}
              </button>
              <button disabled={loading} onClick={() => replace(sample())}>
                Try fictional data
              </button>
            </div>
          </>
        ) : (
          <div className="mcActions">
            <button onClick={() => replace()}>Close review</button>
            <button className="primary" onClick={download}>
              <Download size={17} />
              Save review file
            </button>
          </div>
        )}
      </section>
      {error && <p role="alert">{error}</p>}
      {!packet ? (
        <section className="mcIntro">
          <ClipboardCheck size={28} />
          <h3>Compare the lot with your 130-space register</h3>
          <p>
            Open the original <b>Parking Spots</b> CSV or resume a downloaded
            JSON review. Check spaces on foot or by camera. Record what you see
            and flag anything that needs a second look.
          </p>
          <p>
            Files stay in this browser tab. Save a private review file before
            leaving or signing out. Only recorded checks are included.
          </p>
        </section>
      ) : (
        <>
          <section className="mcProgress">
            <div>
              <b>
                {packet.fictional
                  ? "Fictional walkthrough"
                  : "Private snapshot"}
              </b>{" "}
              · Opened {time(packet.opened)}
              <small>
                {packet.bays.filter((b) => b.occupied).length} listed occupied ·{" "}
                {packet.bays.filter((b) => b.flags.length).length} spaces with
                source issues
              </small>
            </div>
            <div>
              <b>{latest.size} of 130 checked</b>
              <progress
                aria-label="Spaces checked"
                max={130}
                value={latest.size}
              />
            </div>
            <div>
              <b>{approved} approved</b> · {held} on hold · {130 - latest.size}{" "}
              unchecked
              <small>
                {dirty
                  ? "Unsaved checks · Save a review file before leaving"
                  : "Review only · No live import"}
              </small>
            </div>
          </section>
          <p role="status">{notice}</p>
          <div className="mcGrid">
            <section className="mcList">
              <div className="mcTools">
                <label>
                  Find space
                  <input
                    type="search"
                    placeholder="Space, name, plate or ID"
                    value={query}
                    onChange={(e) => search(e.target.value)}
                  />
                </label>
                <label>
                  Show
                  <select
                    value={filter}
                    onChange={(e) => filterBy(e.target.value)}
                  >
                    {options.map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </label>
              </div>
              <small>{shown.length} spaces</small>
              <div className="mcRows">
                {shown.map((b) => (
                  <button
                    className="mcRow"
                    key={b.space}
                    aria-pressed={id === b.space}
                    onClick={() => choose(b.space)}
                  >
                    <b>#{b.space}</b>
                    <span>
                      {b.occupied ? b.name || "Occupied" : "Available"}
                      <small>
                        {[b.truck, b.trailer].filter(Boolean).join(" / ") ||
                          (b.occupied ? "No plate" : "Listed empty")}
                        {!!b.flags.length && " · Check source"}
                      </small>
                    </span>
                    <span data-status={status(b)}>{status(b)}</span>
                    <ChevronRight size={16} />
                  </button>
                ))}
                {!shown.length && (
                  <p>No matching spaces. Change the filter or search.</p>
                )}
              </div>
            </section>
            <section className="mcDetail">
              <h3 ref={review} tabIndex={-1}>
                {current ? "Space " + current.space : "Select a space to check"}
              </h3>
              {current ? (
                <Review
                  key={id + "-" + packet.checks.length}
                  bay={current}
                  history={packet.checks.filter((c) => c.space === id)}
                  actor={actor}
                  record={(c) => {
                    set({ ...packet, checks: [...packet.checks, c] });
                    mark(true);
                    say(
                      "Space " +
                        id +
                        (c.approved ? " approved." : " placed on hold.") +
                        " Save the review file to keep your work.",
                    );
                    const todo = shown.filter(
                      (b) => b.space !== id && !latest.has(b.space),
                    );
                    const next = todo.find((b) => b.space > id) || todo[0];
                    if (next) choose(next.space);
                  }}
                />
              ) : (
                <p>
                  Start with listed occupied spaces. Then check empty spaces for
                  unexpected vehicles.
                </p>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}

function Review({
  bay: b,
  history,
  actor,
  record,
}: {
  bay: Bay;
  history: Check[];
  actor: string;
  record: (c: Check) => void;
}) {
  const last = history.at(-1);
  const [method, via] = useState<Check["method"]>(last?.method || "Lot walk");
  const [observed, observe] = useState<Check["observed"]>();
  const [plate, tag] = useState("");
  const [note, explain] = useState("");
  const entry: Check = {
    space: b.space,
    actor,
    observed: observed || "Unsure",
    method,
    plate: plate.trim(),
    note: note.trim(),
    approved: true,
    at: "",
  };
  const issues = observed ? concerns(b, entry) : b.flags;
  const canApprove = observed && validDecision(b, entry);
  return (
    <>
      <div className="mcSource">
        <b>Spreadsheet · {b.occupied ? "Occupied" : "Available"}</b> · Row{" "}
        {b.row}
        <p>
          {b.name || "No customer listed"}
          <br />
          Truck {b.truck || "—"} · Trailer {b.trailer || "—"}
        </p>
        <small>
          {b.stay || "No stay ID"} · {b.start || "No arrival"} –{" "}
          {b.end || "No departure"}
        </small>
      </div>
      {last && (
        <details>
          <summary>
            Last check · {last.observed} ·{" "}
            {last.approved ? "Approved" : "On hold"}
          </summary>
          {history
            .slice()
            .reverse()
            .map((c, i) => (
              <p key={i}>
                <b>
                  {c.observed} {c.plate} · {c.approved ? "Approved" : "On hold"}
                </b>
                <small>
                  {c.actor} · {time(c.at)} ET · {c.method}
                </small>
                {c.note}
              </p>
            ))}
        </details>
      )}
      <div className="mcTools">
        <label>
          Check method
          <select
            value={method}
            onChange={(e) => via(e.target.value as Check["method"])}
          >
            {methods.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <label>
          Observed
          <select
            value={observed || ""}
            onChange={(e) => {
              observe(e.target.value as Check["observed"]);
              tag("");
            }}
          >
            <option value="" disabled>
              Choose status
            </option>
            {sightings.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
      </div>
      {observed === "Present" && (
        <label>
          Observed plate (optional)
          <input
            value={plate}
            maxLength={40}
            onChange={(e) => tag(e.target.value)}
          />
        </label>
      )}
      {observed === "Temporarily away" && b.occupied && (
        <p>Keep the space assigned while the vehicle is away.</p>
      )}
      {!!issues.length && (
        <p className="mcIssue" role="status">
          {issues.join(" · ")}.{" "}
          {observed === "Blocked" ||
          observed === "Unsure" ||
          (observed === "Temporarily away" && !b.occupied)
            ? "Place on hold for follow-up."
            : "Explain the resolution before approval."}
        </p>
      )}
      <label>
        Review notes
        <textarea
          rows={2}
          maxLength={500}
          value={note}
          onChange={(e) => explain(e.target.value)}
          placeholder="Required for a hold or discrepancy"
        />
      </label>
      <div className="mcActions">
        <button
          disabled={
            !observed || !validDecision(b, { ...entry, approved: false })
          }
          onClick={() =>
            record({ ...entry, approved: false, at: new Date().toISOString() })
          }
        >
          Place on hold
        </button>
        <button
          className="primary"
          disabled={!canApprove}
          onClick={() => record({ ...entry, at: new Date().toISOString() })}
        >
          Approve check
        </button>
      </div>
    </>
  );
}
