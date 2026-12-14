import { useState, useLayoutEffect, useRef } from "react";
import { Data, Space, labels, ledger } from "./model";
import {
  Plus,
  Minus,
  MapPin,
  List,
  Map as MapIcon,
  Navigation,
  Maximize,
} from "lucide-react";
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
  const symbols = ["○", "R", "✓", "◷", "!", "×"];
  const [zoom, Z] = useState(0.8),
    [filter, F] = useState(-1);
  function fit() {
    const v = document.querySelector(".viewport")!;
    Z(Math.min(v.clientWidth / 1520, v.clientHeight / 1480));
    v.scrollTo(0, 0);
  }
  const viewport = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const v = viewport.current;
    if (!v) return;
    const resize = new ResizeObserver(() => {
      Z(
        Math.max(
          v.clientWidth < 600 ? 0.52 : 0.39,
          Math.min((v.clientWidth - 12) / 1520, (v.clientHeight - 12) / 1480),
        ),
      );
    });
    if (v.clientWidth < 600) v.scrollLeft = 133;
    resize.observe(v);
    return () => resize.disconnect();
  }, [list]);
  const { status, active } = ledger(d);
  const counts = labels.map(
    (_, i) => d.spaces.filter((s) => status(s) === i).length,
  );
  return (
    <div className="lot">
      <div className="toolbar">
        <MapPin size={18} /> <span className="place">Pompano Beach, FL</span>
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
            <button
              aria-label="Zoom out"
              onClick={() => Z(Math.max(0.2, zoom - 0.2))}
            >
              <Minus />
            </button>
            <button onClick={() => Z(1)}>{Math.round(zoom * 100)}%</button>
            <button
              aria-label="Zoom in"
              onClick={() => Z(Math.min(2, zoom + 0.2))}
            >
              <Plus />
            </button>
          </>
        )}
      </div>
      {list ? (
        <div className="viewport spaces">
          {d.spaces
            .filter((s) => filter < 0 || status(s) === filter)
            .map((s) => (
              <button
                className={"s" + status(s)}
                key={s.id}
                onClick={() => select(s)}
              >
                #{s.id} {labels[status(s)]}
              </button>
            ))}
        </div>
      ) : (
        <div className="viewport" ref={viewport}>
          <div
            className="plan"
            style={{ width: 1520 * zoom, height: 1480 * zoom }}
          >
            <svg
              viewBox="0 0 1520 1480"
              width="100%"
              height="100%"
              role="img"
              aria-label="Lot diagram. The office is in the lower right, beside the entrance near spaces 113 to 116. Spaces 117 to 123 form the first row in front of the office, with 124 to 130 below."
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
                d="M300 22 L1150 13 L1510 1460 H12Z"
                stroke="#a8b7bc"
                strokeWidth="4"
                fill="#e3e9eb"
              />
              <path
                d="M1070 1480V1100Q1070 1030 980 1030H400Q300 1030 335 850L480 168Q500 70 590 70H870Q930 70 950 190L1000 965"
                fill="none"
                stroke="#abbac1"
                strokeWidth="4"
                strokeDasharray="25 20"
              />
              <path
                d="M1030 580 H1260 L1325 815 H1080Z M1166 1120 H1350 L1366 1200 H1182Z"
                fill="url(#roof)"
                stroke="#768b9e"
                strokeWidth="3"
              />
              <g fill="#344c5b" fontSize="34">
                <text x="1100" y="708">
                  Building
                </text>
                <text x="1266" y="1172" textAnchor="middle" fontWeight="700">
                  Office
                </text>
                <text x="374" y="545">
                  ↕
                </text>
                <text x="963" y="580">
                  ↕
                </text>
                <text x="743" y="1042">
                  ↔
                </text>
              </g>
              <text
                x="1010"
                y="1440"
                fill="#17465c"
                fontWeight="bold"
                fontSize="36"
              >
                ↑ Entrance
              </text>
            </svg>
            {d.spaces.map((s) => {
              const i = status(s);
              const officeRow = s.id >= 117;
              return (
                <button
                  key={s.id}
                  className={"bay s" + i}
                  style={{
                    left: s.x * 100 + "%",
                    top: s.y * 100 + "%",
                    transform:
                      "translate(-50%,-50%) rotate(" + s.angle + "deg)",
                    opacity: filter < 0 || filter === i ? 1 : 0.22,
                    width:
                      (officeRow ? 50 : s.id >= 105 && s.id <= 112 ? 56 : 108) *
                      zoom,
                    height: (officeRow ? 58 : 28) * zoom,
                    fontSize: Math.min(20, zoom * (officeRow ? 25 : 27)),
                    flexDirection: officeRow ? "column" : "row",
                    gap: officeRow ? 0 : undefined,
                  }}
                  aria-label={"Space " + s.id + " " + labels[i]}
                  title={labels[i]}
                  onClick={() => select(s)}
                >
                  {i !== 0 && (s.id < 105 || s.id > 112) && (
                    <span>{symbols[i]}</span>
                  )}
                  {s.id}
                </button>
              );
            })}
          </div>
        </div>
      )}
      <aside>
        <h2>{editing ? "Edit layout" : "Lot overview"}</h2>
        <div className="occupancy">
          <strong className="big">{Math.round(active.length / 1.3)}%</strong>
          <span>{active.length} of 130 occupied</span>
        </div>
        <div className="strip">
          {counts.map((n, i) => (
            <i key={i} className={"s" + i} style={{ flex: n }} />
          ))}
        </div>
        <div className="filters">
          {labels.map((l, i) => (
            <button
              key={l}
              aria-pressed={filter === i}
              className={"row " + (filter === i ? "chosen" : "")}
              onClick={() => F(filter === i ? -1 : i)}
            >
              <i className={"dot s" + i}>{symbols[i]}</i>
              {l}
              <span className="grow" />
              {counts[i]}
            </button>
          ))}
        </div>
        {editing && <p>Select a space to adjust its position.</p>}
        {!list && (
          <button
            onClick={() => {
              const z = Math.max(zoom, 0.85);
              Z(z);
              requestAnimationFrame(() =>
                viewport.current?.scrollTo({
                  top: 1480 * z,
                  left: 1050 * z - 140,
                }),
              );
            }}
          >
            <Navigation size={16} /> Find entrance
          </button>
        )}
      </aside>
    </div>
  );
}
