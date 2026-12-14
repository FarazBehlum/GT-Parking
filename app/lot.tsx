import { useState } from "react";
import { Data, Space, labels, ledger } from "./model";
import { Plus, Minus, Move, MapPin } from "lucide-react";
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
  const { status, active } = ledger(d);
  const counts = labels.map(
    (_, i) => d.spaces.filter((s) => status(s) === i).length,
  );
  return (
    <div className="lot">
      <div className="toolbar">
        <MapPin size={18} /> <span className="place">Pompano Beach</span>
        <button onClick={() => L(!list)}>{list ? "Map" : "List"}</button>
        <span className="grow" />
        {!list && (
          <>
            <button onClick={fit}>Fit</button>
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
        <div className="viewport">
          <div
            className="plan"
            style={{ width: 1520 * zoom, height: 1480 * zoom }}
          >
            <svg viewBox="0 0 1520 1480" width="100%" height="100%" aria-hidden>
              <path
                d="M300 22 L1150 13 L1510 1460 H12Z"
                stroke="#617889"
                strokeWidth="4"
                fill="#233b50"
              />
              <path
                d="M1070 1480V1100Q1070 1030 980 1030H400Q300 1030 335 850L480 168Q500 70 590 70H870Q930 70 950 190L1000 965"
                fill="none"
                stroke="#678095"
                strokeWidth="4"
                strokeDasharray="25 20"
              />
              <path
                d="M1030 580 H1260 L1325 815 H1080Z M1150 1120 H1365 L1380 1200 H1170Z"
                fill="#3c5469"
                stroke="#768b9e"
                strokeWidth="3"
              />
              <g fill="#bcd0df" fontSize="34">
                <text x="1100" y="708">
                  Building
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
                fill="#ffd584"
                fontWeight="bold"
                fontSize="30"
              >
                ↑ Entrance
              </text>
            </svg>
            {d.spaces.map((s) => {
              const i = status(s);
              return (
                <button
                  key={s.id}
                  className={"bay s" + i}
                  style={{
                    left: s.x * 100 + "%",
                    top: s.y * 100 + "%",
                    transform:
                      "translate(-50%,-50%) rotate(" +
                      s.angle +
                      "deg) scale(" +
                      zoom +
                      ")",
                    opacity: filter < 0 || filter === i ? 1 : 0.22,
                    width: s.id >= 105 && s.id <= 112 ? 53 : 96,
                  }}
                  aria-label={"Space " + s.id + " " + labels[i]}
                  title={labels[i]}
                  onClick={() => select(s)}
                >
                  <span>{symbols[i]}</span>
                  {s.id}
                </button>
              );
            })}
          </div>
        </div>
      )}
      <aside>
        <h2>{editing ? "Edit layout" : "Lot overview"}</h2>
        <strong className="big">{active.length} / 130</strong> occupied
        <div className="strip">
          {counts.map((n, i) => (
            <i key={i} className={"s" + i} style={{ flex: n }} />
          ))}
        </div>
        {labels.map((l, i) => (
          <button
            key={l}
            className={"row " + (filter === i ? "chosen" : "")}
            onClick={() => F(filter === i ? -1 : i)}
          >
            <i className={"dot s" + i}>{symbols[i]}</i>
            {l}
            <span className="grow" />
            {counts[i]}
          </button>
        ))}
        <p>
          <Move size={16} /> Use Fit to see the lot or List for larger targets.{" "}
          {editing
            ? "Choose a number to adjust its position."
            : "Select a space to view or assign it."}
        </p>
        {!list && (
          <button
            onClick={() =>
              document
                .querySelector(".viewport")
                ?.scrollTo({ top: 1480 * zoom, left: 1050 * zoom - 140 })
            }
          >
            Find entrance
          </button>
        )}
      </aside>
    </div>
  );
}
