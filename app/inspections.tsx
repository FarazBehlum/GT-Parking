import { useEffect, useState, useRef } from "react";
import { Camera, Footprints, Check, RefreshCw } from "lucide-react";
import {
  type Data,
  type Rental,
  type Input,
  call,
  confirmationNumber,
  time,
} from "./model";

type Expected = {
  status: string;
  rental?: number;
  plate?: string;
  unit?: string;
  trailer?: string;
  blocked?: string;
};
type Bay = { space: number; expected: Expected };
type Round = {
  id: number;
  started: string;
  inspector: string;
  finished?: string;
  finisher?: string;
  finish_note?: string;
  count: number;
  issues: number;
};
type Entry = Bay & {
  id: number;
  round_id: number;
  inspector: string;
  source: string;
  recorded: string;
  identifier?: string;
  note?: string;
  observation: string;
  flagged: boolean;
  attached: boolean;
  resolution?: string;
  resolved?: string;
  resolver?: string;
};
// Spaces with no vehicle on record can be marked empty together. Checked-in
// and leased spaces always get a look each.
const noVehicle = ["No current assignment", "Reserved", "Blocked"];
function ranges(ids: number[]) {
  const out: string[] = [];
  for (let i = 0; i < ids.length;) {
    let j = i;
    while (j + 1 < ids.length && ids[j + 1] === ids[j] + 1) j++;
    // A word joiner keeps a range such as #69–70 on one line.
    out.push("#" + ids[i] + (j > i ? "–\u2060" + ids[j] : ""));
    i = j + 1;
  }
  return out.join(", ");
}
type Board = {
  active: number | null;
  spaces: Bay[];
  rounds: Round[];
  checks: Entry[];
};

export async function compress(file: File, receipt = false) {
  if (file.size > 12000000) throw Error("Choose a photo under 12 MB.");
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const magic = Array.from(bytes).join(",") + ",";
  if (
    !(file.type === "image/jpeg" && magic.startsWith("255,216,255,")) &&
    !(
      file.type === "image/png" && magic.startsWith("137,80,78,71,13,10,26,10,")
    )
  )
    throw Error("Choose a JPEG or PNG image.");
  const image = await createImageBitmap(file);
  if (image.width * image.height > 50000000) {
    image.close();
    throw Error("Image dimensions too large.");
  }
  const scale = Math.min(
    1,
    (receipt ? 1800 : 960) / Math.max(image.width, image.height),
  );
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  const photo = canvas.toDataURL("image/jpeg", 0.72);
  if (photo.length > (receipt ? 1333359 : 350000))
    throw Error("Photo too large. Choose a smaller image.");
  return photo;
}

function Assignment({ expected: e }: { expected: Expected }) {
  return (
    <div>
      <strong>{e.status}</strong>
      <small>
        {[
          e.rental && confirmationNumber(e.rental),
          e.plate && "Plate " + e.plate,
          e.unit && "Unit " + e.unit,
          e.trailer && "Trailer " + e.trailer,
          e.blocked,
        ]
          .filter(Boolean)
          .join(" · ")}
      </small>
    </div>
  );
}

export function Inspections({
  report,
  d,
  show,
}: {
  d: Data;
  report: (source: { space: number; check: number; rental?: number }) => void;
  show: (r: Rental) => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const markButton = useRef<HTMLButtonElement>(null),
    confirmBox = useRef<HTMLDivElement>(null),
    refocus = useRef(false);
  const [confirming, confirm] = useState(false);
  const [board, set] = useState<Board>();
  const [tab, switchTab] = useState("Round");
  const [space, jump] = useState(0);
  const [source, choose] = useState("Lot walk");
  const [history, select] = useState(0);
  const [busy, lock] = useState(false);
  const [error, fail] = useState("");
  const [message, say] = useState("");
  const [photo, display] = useState<{ id: number; url: string }>();
  const staff = (id?: string) =>
    d.employees.find((e) => e.id === id)?.name || "Employee";
  async function run(action: string, p: Input = {}, file?: File) {
    if (busy) return;
    lock(true);
    fail("");
    say("");
    try {
      if (file?.size) p.photo = await compress(file);
      const result = await call("inspection" + action, p);
      if (action === "Photo") {
        display({ id: Number(p.id), url: result });
        return;
      }
      const next: Board = result;
      set(next);
      confirm(false);
      if (action === "Start") {
        jump(0);
        select(0);
      }
      if (action === "Save") {
        const saved = next.checks.find(
          (c) => c.round_id === p.round && c.space === p.space,
        )!;
        say(
          "Space " +
            p.space +
            " · " +
            saved.observation +
            (saved.flagged ? " · Sent to review" : " · Saved"),
        );
        const remaining = next.spaces.filter(
          (s) =>
            !next.checks.some(
              (c) => c.round_id === next.active && c.space === s.space,
            ),
        );
        jump(
          (remaining.find((s) => s.space > Number(p.space)) || remaining[0])
            ?.space || 0,
        );
      }
      if (action === "Empty") {
        const left = next.spaces.filter(
          (s) =>
            !next.checks.some(
              (c) => c.round_id === next.active && c.space === s.space,
            ),
        );
        say(
          "Marked " +
            JSON.parse(String(p.spaces)).length +
            " spaces empty. " +
            (left.length
              ? left.length +
                (left.length === 1 ? " space" : " spaces") +
                " left to check."
              : "Every space is checked."),
        );
        jump(left[0]?.space || 0);
      }
      if (action === "Finish") {
        select(Number(p.round));
        switchTab("History");
        say("Round saved. Open issues remain in Review.");
      }
      if (action === "Resolve") {
        say("Resolution saved.");
        select(0);
      }
      if (action === "Read" && p.round) select(Number(p.round));
    } catch (e) {
      fail((e as Error).message);
    } finally {
      lock(false);
    }
  }
  useEffect(() => {
    void run("Read");
  }, []);
  const open = board?.checks.filter((c) => c.flagged && !c.resolved) || [];
  const round = board?.active;
  const checks = board?.checks.filter((c) => c.round_id === round) || [];
  const total = board?.spaces.length || 0;
  const remaining =
    board?.spaces.filter((s) => !checks.some((c) => c.space === s.space)) || [];
  const current = remaining.find((s) => s.space === space) || remaining[0];
  const session = board?.rounds.find((r) => r.id === round);
  useEffect(() => {
    if (
      tab === "Round" &&
      /^(Space|Marked) /.test(message) &&
      heading.current
    ) {
      heading.current.focus({ preventScroll: true });
      heading.current.scrollIntoView({ block: "center" });
    }
  }, [message, tab]);
  const selected = board?.rounds.find((r) => r.id === history);
  const empties = remaining.filter((s) =>
    noVehicle.includes(s.expected.status),
  );
  useEffect(() => {
    if (confirming) confirmBox.current?.focus();
    else if (refocus.current) markButton.current?.focus();
    refocus.current = false;
  }, [confirming]);
  function cancel() {
    refocus.current = true;
    confirm(false);
  }
  function record(c: Entry) {
    const rental = d.rentals.find((r) => r.id === c.expected.rental);
    return (
      <article key={c.id} className="inspectionRecord">
        <h3>
          #{c.space} · {c.observation} {c.identifier}
        </h3>
        <small>
          Round {c.round_id} · {c.source} · {staff(c.inspector)} ·{" "}
          {time(c.recorded)}
        </small>
        <Assignment expected={c.expected} />
        {c.note && <p>{c.note}</p>}
        <button
          onClick={() =>
            report({ space: c.space, check: c.id, rental: c.expected.rental })
          }
        >
          Report issue
        </button>
        {rental && <button onClick={() => show(rental)}>Open stay</button>}
        {c.attached &&
          (photo?.id === c.id ? (
            <>
              <img src={photo.url} alt={"Inspection of space " + c.space} />
              <button onClick={() => display(undefined)}>Hide photo</button>
            </>
          ) : (
            <button disabled={busy} onClick={() => run("Photo", { id: c.id })}>
              View photo
            </button>
          ))}
        {c.resolved ? (
          <p>
            Resolved by {staff(c.resolver)} · {time(c.resolved)}
            <br />
            {c.resolution}
          </p>
        ) : (
          c.flagged && <strong>Open issue</strong>
        )}
        {tab === "Review" && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void run("Resolve", {
                id: c.id,
                note: String(new FormData(e.currentTarget).get("note")),
              });
            }}
          >
            <label>
              Resolution
              <input name="note" maxLength={600} required />
            </label>
            <button disabled={busy}>Resolve issue</button>
          </form>
        )}
      </article>
    );
  }
  return (
    <div className="inspections">
      <div className="cashTabs">
        {["Round", "Review", "History"].map((t) => (
          <button
            disabled={busy}
            key={t}
            aria-pressed={t === tab}
            onClick={() => {
              switchTab(t);
              fail("");
              say("");
              display(undefined);
              confirm(false);
            }}
          >
            {t}
            {t === "Review" ? " (" + open.length + ")" : ""}
          </button>
        ))}
        <button
          disabled={busy}
          aria-label="Refresh inspection"
          onClick={() => run("Read", history ? { round: history } : {})}
        >
          <RefreshCw size={17} />
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      <div role="status">{busy ? "Working…" : message}</div>
      {board &&
        tab === "Round" &&
        (!session ? (
          <section>
            <h2>Check the lot</h2>
            <p>
              Verify {total} spaces on foot or by camera. Employees can share a
              round and resume it later.
            </p>
            <button
              className="primary"
              disabled={busy}
              onClick={() => run("Start")}
            >
              Start inspection
            </button>
          </section>
        ) : (
          <>
            <section className="roundHead">
              <div>
                <b>
                  Round {round} · {checks.length} of {total} checked
                </b>
                <small>
                  Started by {staff(session.inspector)} ·{" "}
                  {time(session.started)} · {session.issues} flagged
                </small>
                <progress value={checks.length} max={total} />
              </div>
              {current && (
                <label>
                  Jump to unchecked space
                  <select
                    value={current.space}
                    disabled={busy}
                    onChange={(e) => jump(+e.target.value)}
                  >
                    {remaining.map((s) => (
                      <option key={s.space} value={s.space}>
                        #{s.space} · {s.expected.status}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </section>
            {session && empties.length > 0 && (
              <section className="markEmpty" aria-labelledby="mark-empty">
                {!confirming ? (
                  <>
                    <div>
                      <h3 id="mark-empty">Mark the rest empty</h3>
                      <small>
                        {empties.length} unchecked{" "}
                        {empties.length === 1 ? "space has" : "spaces have"} no
                        vehicle on record. Log any vehicle you see in them
                        first.
                      </small>
                    </div>
                    <button
                      ref={markButton}
                      disabled={busy}
                      onClick={() => confirm(true)}
                    >
                      Mark {empties.length} empty…
                    </button>
                  </>
                ) : (
                  <div
                    ref={confirmBox}
                    tabIndex={-1}
                    className="markEmptyConfirm"
                    onKeyDown={(e) => {
                      if (e.key === "Escape") cancel();
                    }}
                  >
                    <h3 id="mark-empty">
                      Mark {empties.length}{" "}
                      {empties.length === 1 ? "space" : "spaces"} empty?
                    </h3>
                    <p>{ranges(empties.map((s) => s.space))}</p>
                    <small>
                      Recorded as {source} under your name. Saved checks can’t
                      be changed.
                      {remaining.length > empties.length &&
                        " " +
                          (remaining.length - empties.length) +
                          " checked-in or leased " +
                          (remaining.length - empties.length === 1
                            ? "space still needs"
                            : "spaces still need") +
                          " a check each."}
                    </small>
                    <div className="markEmptyActions">
                      <button
                        className="primary"
                        disabled={busy}
                        onClick={() =>
                          run("Empty", {
                            round: session.id,
                            source,
                            spaces: JSON.stringify(
                              empties.map((s) => ({
                                space: s.space,
                                expected: s.expected,
                              })),
                            ),
                          })
                        }
                      >
                        Mark {empties.length} empty
                      </button>
                      <button disabled={busy} onClick={cancel}>
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </section>
            )}
            {current && (
              <section
                className="bayCheck"
                key={
                  round + "-" + current.space + JSON.stringify(current.expected)
                }
              >
                <div className="bayIdentity">
                  <h2 ref={heading} tabIndex={-1}>
                    #{current.space}
                  </h2>
                  <Assignment expected={current.expected} />
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const f = new FormData(e.currentTarget);
                    void run(
                      "Save",
                      {
                        round: session.id,
                        space: current.space,
                        source,
                        expected: JSON.stringify(current.expected),
                        seen: String(f.get("seen")),
                        identifier: String(f.get("identifier")),
                        note: String(f.get("note")),
                      },
                      f.get("file") as File,
                    );
                  }}
                >
                  <div className="cashTabs">
                    <button
                      type="button"
                      aria-pressed={source === "Lot walk"}
                      onClick={() => choose("Lot walk")}
                    >
                      <Footprints size={17} /> Lot walk
                    </button>
                    <button
                      type="button"
                      aria-pressed={source === "Camera"}
                      onClick={() => choose("Camera")}
                    >
                      <Camera size={17} /> Camera
                    </button>
                  </div>
                  <fieldset>
                    <legend>What do you see?</legend>
                    {[
                      ["Leased", "Checked in"].includes(current.expected.status)
                        ? "Matches"
                        : "Vehicle present",
                      "Empty",
                      "Wrong vehicle",
                      "Wrong space",
                      "Needs review",
                    ].map((v) => (
                      <label key={v}>
                        <input type="radio" name="seen" required value={v} />
                        {v === "Empty" &&
                        current.expected.status === "Checked in"
                          ? "Temporarily away"
                          : v}
                      </label>
                    ))}
                  </fieldset>
                  <small>
                    Matches and empty spaces, including temporary absences, stay
                    off the review list. No assignments change.
                  </small>
                  <div className="checkFields">
                    <label>
                      Plate, unit or trailer
                      <input name="identifier" maxLength={60} />
                    </label>
                    <label>
                      Notes
                      <input name="note" maxLength={600} />
                    </label>
                  </div>
                  <label>
                    Optional photo
                    <input type="file" name="file" accept="image/*" />
                  </label>
                  <button className="primary" disabled={busy}>
                    <Check size={18} /> Save and next
                  </button>
                </form>
              </section>
            )}
            <details open={!current}>
              <summary>Finish round · {remaining.length} unchecked</summary>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void run("Finish", {
                    round: session.id,
                    count: checks.length,
                    note: String(new FormData(e.currentTarget).get("note")),
                  });
                }}
              >
                <label>
                  {current ? "Why are spaces being skipped?" : "Closing notes"}
                  <input required={!!current} maxLength={600} name="note" />
                </label>
                <button disabled={busy}>Finish inspection</button>
              </form>
            </details>
            <details>
              <summary>Checked spaces ({checks.length})</summary>
              {checks.map(record)}
            </details>
          </>
        ))}
      {board && tab === "Review" && (
        <>
          <p>
            Verify the vehicle or contact the office. Resolving an issue leaves
            reservations and charges unchanged.
          </p>
          {open.length ? open.map(record) : <section>No open issues.</section>}
        </>
      )}
      {board && tab === "History" && (
        <section>
          <h2>Inspection history</h2>
          {!board.rounds.length && <p>No inspections yet.</p>}
          {board.rounds.map((r) => (
            <button
              key={r.id}
              className="row"
              disabled={busy}
              aria-pressed={history === r.id}
              onClick={() => run("Read", { round: r.id })}
            >
              Round {r.id} · {staff(r.inspector)} · {time(r.started)} ·{" "}
              {r.finished ? "Finished" : "In progress"}
              <b>
                {r.count}/{total} checked · {r.issues} flagged
              </b>
            </button>
          ))}
          {selected && (
            <>
              <h3>Round {history}</h3>
              {selected.finished && (
                <p>
                  Finished by {staff(selected.finisher)} ·{" "}
                  {time(selected.finished)} · {total - selected.count} skipped
                  <br />
                  {selected.finish_note}
                </p>
              )}
              {board.checks.filter((c) => c.round_id === history).map(record)}
            </>
          )}
        </section>
      )}
    </div>
  );
}
