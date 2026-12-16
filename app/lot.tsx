import { useMemo, useState, useLayoutEffect, useRef } from "react";
import { LotDates, DateSpace } from "./lot-dates";
import { lotDay, dayLabels, dateShift } from "./lot-day";
import {
  Data,
  Space,
  labels as liveLabels,
  ledger,
  day,
  calendarDate,
} from "./model";
import {
  Plus,
  Minus,
  Expand,
  Shrink,
  List,
  Map as MapIcon,
  Navigation,
  Maximize,
} from "lucide-react";
const zones = [
  [1, 38, "Left edge"],
  [39, 62, "Center left"],
  [63, 88, "Center right"],
  [89, 104, "Upper right"],
  [105, 112, "Bottom row"],
  [113, 116, "Entrance 1"],
  [117, 130, "Office"],
] as const;

// The Entrance 2 lane follows the left boundary in one straight run.
const road =
  "M210 1470L466 177Q490 78 586 78H836Q903 78 920 179L996 924Q1008 1040 922 1040 M295 1040H970Q1070 1040 1070 1140V1470";

export function Lot({
  d,
  select,
  editing,
}: {
  d: Data;
  select: (s: Space) => void;
  editing: boolean;
}) {
  const [list, L] = useState(false);
  const liveSymbols = ["○", "R", "✓", "◷", "!", "×", "L"];
  const [zoom, Z] = useState(0.8),
    [filter, F] = useState(-1);
  const viewport = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState(1);
  const [expanded, expand] = useState(false);
  const [area, setArea] = useState("");
  const scaleX = wide * zoom;
  const labelScale = Math.min(1.2, Math.sqrt(wide));
  function fit() {
    const v = viewport.current;
    if (!v) return;
    const w = v.clientWidth - 12,
      h = v.clientHeight - 12;
    // Fit the full lot vertically and use the available desktop width.
    // Cap the stretch on ultrawide displays. Text retains its own proportions.
    const factor = Math.min(2.25, Math.max(1, (w * 1480) / (h * 1520)));
    setWide(factor);
    Z(Math.min(w / (1520 * factor), h / 1480));
    setArea("");
    v.scrollTo(0, 0);
  }
  function focusAt(z: number, x: number, y: number) {
    const v = viewport.current;
    if (!v) return;
    Z(z);
    requestAnimationFrame(() =>
      v.scrollTo({
        left: x * 1520 * wide * z - v.clientWidth / 2,
        top: y * 1480 * z - v.clientHeight / 2,
      }),
    );
  }
  function magnify(z: number) {
    const v = viewport.current;
    if (!v) return;
    focusAt(
      Math.max(0.2, Math.min(2, z)),
      (v.scrollLeft + v.clientWidth / 2) /
        Math.max(v.clientWidth, 1520 * scaleX),
      (v.scrollTop + v.clientHeight / 2) /
        Math.max(v.clientHeight, 1480 * zoom),
    );
  }
  function jump(value: string) {
    if (!value) {
      fit();
      return;
    }
    if (value === "second") {
      setArea(value);
      focusAt(
        Math.min(1.25, (viewport.current!.clientWidth - 24) / (340 * wide)),
        275 / 1520,
        1350 / 1480,
      );
      return;
    }
    const zone = zones[Number(value)];
    const members = d.spaces.filter((s) => s.id >= zone[0] && s.id <= zone[1]);
    const xs = members.map((s) => Number(s.x)),
      ys = members.map((s) => Number(s.y));
    const v = viewport.current!;
    const z = Math.max(
      zone[0] === 105 || zone[0] === 117 ? 0.45 : 0.78,
      Math.min(
        1.25,
        (v.clientHeight - 80) /
          ((Math.max(...ys) - Math.min(...ys)) * 1480 || 1),
        (v.clientWidth - 60) /
          ((Math.max(...xs) - Math.min(...xs)) * 1520 * wide || 1),
      ),
    );
    setArea(value);
    focusAt(
      z,
      (Math.min(...xs) + Math.max(...xs)) / 2,
      Math.min(
        (Math.min(...ys) + Math.max(...ys)) / 2,
        Math.min(...ys) +
          (v.clientHeight / 2 - (zone[0] === 105 ? 65 * z + 6 : 46)) /
            (1480 * z),
      ),
    );
  }
  useLayoutEffect(() => {
    const v = viewport.current;
    if (!v) return;
    const resize = new ResizeObserver(() => {
      if (v.clientWidth < 570) {
        setWide(1);
        Z(0.68);
        setArea("");
        requestAnimationFrame(() =>
          v.scrollTo({ left: 705 * 0.68 - v.clientWidth / 2, top: 0 }),
        );
      } else fit();
    });
    resize.observe(v);
    return () => resize.disconnect();
  }, [list]);
  useLayoutEffect(() => {
    if (!expanded) return;
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector("dialog[open]"))
        expand(false);
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [expanded]);
  const [selected, setDate] = useState("");
  const [detail, inspect] = useState<number>();
  const date = editing ? "" : selected;
  const today = day(new Date());
  const week = useMemo(
    () =>
      editing
        ? []
        : Array.from({ length: 7 }, (_, i) =>
            lotDay(d, dateShift(today, i), today),
          ),
    [d, today, editing],
  );
  const view = useMemo(
    () =>
      date ? week.find((v) => v.date === date) || lotDay(d, date, today) : null,
    [week, date, d, today],
  );
  const { status: liveStatus, active } = ledger(d);
  const status = (s: Space) =>
    view ? view.spaces.get(s.id)!.state : liveStatus(s);
  const labels = view ? dayLabels : liveLabels;
  const symbols = view
    ? ["○", "R", "P", "?", "!", "×", "L", "M", "?"]
    : liveSymbols;
  function chooseDate(value: string) {
    if (!date || !value || value < today !== date < today) F(-1);
    inspect(undefined);
    setDate(value);
  }
  function openBay(s: Space) {
    if (view) inspect(s.id);
    else select(s);
  }

  const counts = labels.map(
    (_, i) => d.spaces.filter((s) => status(s) === i).length,
  );
  const shown = d.spaces.filter((s) => filter < 0 || status(s) === filter);
  function changeStatus(next: number) {
    F(next);
    if (next >= 0 && !list) fit();
  }
  return (
    <div
      className={
        "lot" +
        (expanded ? " expanded" : "") +
        (editing ? "" : " timedLot") +
        (view ? " datedLot" : "")
      }
    >
      {!editing && (
        <LotDates date={date} today={today} week={week} choose={chooseDate} />
      )}
      {view && detail && (
        <DateSpace
          data={d}
          id={detail}
          view={view}
          close={() => inspect(undefined)}
        />
      )}

      <div className="mapControls">
        <label className="statusPick">
          Status
          <select
            aria-label="Filter by parking status"
            value={filter}
            onChange={(event) => changeStatus(Number(event.target.value))}
          >
            <option value={-1}>All spaces ({d.spaces.length})</option>
            {labels.map((label, i) => (
              <option key={label} value={i}>
                {label} ({counts[i]})
              </option>
            ))}
          </select>
        </label>
        <div className="toolbar">
          {!list && (
            <select
              aria-label="Jump to parking area"
              className="areaPick"
              value={area}
              onChange={(e) => jump(e.target.value)}
            >
              <option value="">Jump to area</option>
              {zones.map(([first, last, label], i) => (
                <option key={first} value={i}>
                  {label} · {first}–{last}
                </option>
              ))}
              <option value="second">Entrance 2 · Left of 105</option>
            </select>
          )}
          <button onClick={() => L(!list)}>
            {list ? <MapIcon size={16} /> : <List size={16} />}
            {list ? "Map" : "List"}
          </button>
          <span className="grow" />
          {!list && (
            <>
              <button onClick={fit}>
                <Maximize size={15} />
                Fit
              </button>
              <button aria-label="Zoom out" onClick={() => magnify(zoom - 0.2)}>
                <Minus />
              </button>
              <button
                className="percentage"
                aria-label="Reset zoom to 100%"
                onClick={() => magnify(1)}
              >
                {Math.round(zoom * 100)}%
              </button>
              <button aria-label="Zoom in" onClick={() => magnify(zoom + 0.2)}>
                <Plus />
              </button>
            </>
          )}
          <button
            aria-label={expanded ? "Exit expanded map" : "Expand map"}
            onClick={() => expand(!expanded)}
          >
            {expanded ? <Shrink /> : <Expand />}
          </button>
        </div>
        {shown.length === 0 && (
          <span role="status" className="emptyStatus">
            No matching spaces. Choose another status or All spaces.
          </span>
        )}
      </div>
      {list ? (
        <div className="viewport spaces">
          {shown.map((s) => (
            <button
              className={"s" + status(s)}
              key={s.id}
              onClick={() => openBay(s)}
            >
              #{s.id} {labels[status(s)]}
            </button>
          ))}
        </div>
      ) : (
        <div className="viewport" ref={viewport}>
          <div
            className="plan"
            style={{ width: 1520 * scaleX, height: 1480 * zoom }}
          >
            <svg
              preserveAspectRatio="none"
              viewBox="0 0 1520 1480"
              width="100%"
              height="100%"
              role="img"
              aria-label="Lot diagram. The reserved parking area is between the mechanical workshop and the office. The office is in the lower right, beside Entrance 1 near spaces 113 to 116. A gate crosses the Entrance 1 lane above spaces 113 and 117. A wall separates space 112 from spaces 113 to 116. Entrance 2 has a gate left of space 105. Spaces 117 to 123 form the first row in front of the office, with 124 to 130 below."
            >
              <defs>
                <pattern
                  id="roof"
                  width="14"
                  height="14"
                  patternUnits="userSpaceOnUse"
                  patternTransform="rotate(75)"
                >
                  <rect width="14" height="14" fill="#ced7da" />
                  <path d="M0 0V14" stroke="#b5c1c6" strokeWidth="4" />
                </pattern>
              </defs>
              <path
                d="M270 22 L1164 13 L1510 1460 H3Z"
                stroke="#8fa5ac"
                strokeWidth="4"
                fill="#e6ebed"
              />
              <path
                d={road}
                fill="none"
                stroke="#f9fbfc"
                strokeWidth="102"
                strokeLinejoin="round"
              />

              <path
                d={road}
                fill="none"
                stroke="#a6b7bf"
                strokeWidth="3"
                strokeDasharray="20 18"
              />
              <path
                d="M1030 580 H1260 L1325 815 H1080Z M1166 1120 H1350 L1366 1200 H1182Z"
                fill="url(#roof)"
                stroke="#768b9e"
                strokeWidth="3"
              />
              <path
                d="M1092 851 H1333 L1387 1084 H1150 Z"
                fill="#f8fafb"
                stroke="#718892"
                strokeWidth="3"
                strokeDasharray="12 8"
              />
              <g fill="#344c5b" fontSize={34 * labelScale}>
                <text
                  transform={`translate(1238 958) scale(${1 / wide} 1)`}
                  textAnchor="middle"
                  fontSize={32 * labelScale}
                >
                  Reserved{" "}
                  <tspan x="0" dy="40">
                    parking area
                  </tspan>
                </text>
                <text
                  transform={`translate(1175 708) scale(${1 / wide} 1)`}
                  textAnchor="middle"
                >
                  Workshop
                </text>
                <text
                  transform={`translate(1266 1172) scale(${1 / wide} 1)`}
                  textAnchor="middle"
                  fontWeight="700"
                >
                  Office
                </text>
                <text x="379" y="545">
                  ↕
                </text>
                <text x="943" y="580">
                  ↕
                </text>
                <text x="743" y="1052">
                  ↔
                </text>
              </g>
              <g aria-label="Wall between 112 and 113–116">
                <path d="M870 1459V1216" stroke="#354b58" strokeWidth="20" />
                <path
                  d="M870 1459V1216"
                  stroke="#9cafb8"
                  strokeWidth="9"
                  strokeDasharray="27 5"
                />
                <text
                  transform={"translate(870 1197) scale(" + 1 / wide + " 1)"}
                  fill="#304956"
                  fontSize={30 * labelScale}
                  fontWeight="bold"
                  textAnchor="middle"
                >
                  Wall
                </text>
              </g>
              {[
                {
                  label: "Gate above spaces 113 and 117",
                  x: 870,
                  y: 1216,
                  width: 290,
                  caption: 170,
                },
                {
                  label: "Gate at Entrance 2",
                  x: 151,
                  y: 1344,
                  width: 168,
                  caption: 84,
                },
              ].map(({ label, x, y, width, caption }) => (
                <g
                  key={label}
                  aria-label={label}
                  transform={"translate(" + x + " " + y + ")"}
                >
                  <rect
                    x="0"
                    y="-9"
                    width={width}
                    height="18"
                    rx="3"
                    fill="#354b58"
                  />
                  <path
                    d={"M10 0H" + (width - 10)}
                    stroke="#fff"
                    strokeWidth="10"
                    strokeDasharray="17 10"
                  />
                  <path
                    d={"M0 -15V15 M" + width + " -15V15"}
                    stroke="#354b58"
                    strokeWidth="19"
                  />
                  <text
                    transform={
                      "translate(" + caption + " -24) scale(" + 1 / wide + " 1)"
                    }
                    fill="#304956"
                    fontSize={30 * labelScale}
                    fontWeight="bold"
                    textAnchor="middle"
                  >
                    Gate
                  </text>
                </g>
              ))}
              {[1136, 235].map((x, i) => (
                <g key={x} transform={"translate(" + x + " 1428)"}>
                  <rect
                    x="-126"
                    y="-31"
                    width="252"
                    height="61"
                    rx="7"
                    fill="#163e4a"
                  />
                  <text
                    transform={"translate(0 11) scale(" + 1 / wide + " 1)"}
                    textAnchor="middle"
                    fill="#fff"
                    fontWeight="bold"
                    fontSize={32 * labelScale}
                  >
                    ↑ Entrance {i + 1}
                  </text>
                </g>
              ))}
            </svg>
            {shown.map((s) => {
              const i = status(s);
              const officeRow = s.id >= 117;
              const stackOffice = officeRow && wide < 1.8;
              const bottomRow = s.id >= 105 && s.id <= 112;
              const centerLeft = s.id >= 39 && s.id <= 62;
              const centerRight = s.id >= 63 && s.id <= 88;
              // Extend the left-facing bays toward the lane, keeping the aisle between rows clear.
              const bayWidth = officeRow
                ? 50
                : bottomRow
                  ? 56
                  : centerLeft
                    ? 172
                    : centerRight
                      ? 132
                      : 114;
              return (
                <button
                  key={s.id}
                  className={"bay s" + i}
                  style={{
                    left: (s.x * 1520 - (centerLeft ? 20 : 0)) * scaleX,
                    top: s.y * 100 + "%",
                    transform:
                      "translate(-50%,-50%) rotate(" + s.angle + "deg)",
                    width: bayWidth * scaleX,
                    height: (officeRow ? 58 : bottomRow ? 130 : 28) * zoom,
                    fontSize: Math.min(
                      18,
                      zoom * (stackOffice ? 25 : Math.min(30, 27 * labelScale)),
                    ),
                    flexDirection: stackOffice || bottomRow ? "column" : "row",
                    gap: stackOffice ? 0 : officeRow ? "0.15em" : undefined,
                  }}
                  aria-label={"Space " + s.id + " " + labels[i]}
                  title={labels[i]}
                  onClick={() => openBay(s)}
                >
                  {i !== 0 && <span>{symbols[i]}</span>}
                  {s.id}
                </button>
              );
            })}
          </div>
        </div>
      )}
      <aside>
        <h2>
          {editing
            ? "Edit layout"
            : view
              ? view.past
                ? "Recorded occupancy"
                : "Projected occupancy"
              : "Lot overview"}
        </h2>
        {view && (
          <div className="lotDayTitle" role="status">
            {calendarDate(view.date)}
            <small>
              {view.past ? "History" : "Full-day projection"} · Read only
            </small>
          </div>
        )}
        <div className="occupancy">
          <strong className="big">
            {view
              ? view.past && !view.used && view.spaces.size === counts[8]
                ? "—"
                : view.percent + "%"
              : Math.round(active.length / 1.3) + "%"}
          </strong>
          <span>
            {view
              ? view.used + " of 130 " + (view.past ? "recorded" : "committed")
              : active.length + " of 130 occupied"}
          </span>
        </div>
        <div className="strip">
          {counts.map((n, i) => (
            <i key={i} className={"s" + i} style={{ flex: n }} />
          ))}
        </div>
        {view && (
          <div className="lotTraffic">
            <span>
              <b>{view.arrivals}</b>{" "}
              {view.arrivals === 1 ? "Arrival" : "Arrivals"}
            </span>
            <span>
              <b>{view.departures}</b>{" "}
              {view.departures === 1 ? "Departure" : "Departures"}
            </span>
          </div>
        )}
        <div className="filters">
          {labels.map((l, i) => (
            <button
              key={l}
              aria-pressed={filter === i}
              className={"row " + (filter === i ? "chosen" : "")}
              onClick={() => changeStatus(filter === i ? -1 : i)}
            >
              <i className={"dot s" + i}>{symbols[i]}</i>
              {l}
              <span className="grow" />
              {counts[i]}
            </button>
          ))}
        </div>
        {filter >= 0 && (
          <button className="resetFilter" onClick={() => F(-1)}>
            Clear status filter
          </button>
        )}
        {view && (
          <small>
            {view.past
              ? "Unknown means there is no record of occupancy or a block."
              : "Includes reservations and continuing stays. Unconfirmed renewals are excluded."}
          </small>
        )}
        {editing && <p>Select a space to adjust its position.</p>}
        {!list && (
          <>
            <button onClick={() => jump("5")}>
              <Navigation size={16} /> Find entrance 1
            </button>
            <button onClick={() => jump("second")}>
              <Navigation size={16} /> Find entrance 2
            </button>
          </>
        )}
      </aside>
    </div>
  );
}
