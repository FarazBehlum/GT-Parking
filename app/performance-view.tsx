import { EmployeeReport } from "./employee-report";
import { useState, useEffect, useMemo } from "react";
import { Download, FileDown } from "lucide-react";
import {
  call,
  type Data,
  type Rental,
  day,
  calendarDate,
  anniversary,
  time,
  money,
  confirmationNumber,
} from "./model";
import { performanceReport, type Snapshot } from "./performance";
// Loaded with the app so an open tab can still make the PDF after a deployment
// retires older script files (D-065).
import { renderReportPdf, type PdfSelection } from "./report-pdf";

const dollars = (n: number) => money(n / 100);
const pct = (n: number, capacity: number) =>
  capacity > 0 ? ((100 * n) / capacity).toFixed(1) + "%" : "—";
const month = (label: string) =>
  new Date(label + "T12:00Z").toLocaleDateString("en-US", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
const amount = (n: number) => (n / 100).toFixed(2);
const tabs = ["Monthly", "By space", "Outstanding"];
const ages = [
  "All open",
  "Overdue",
  "1–30 days",
  "31–60 days",
  "61+ days",
  "Due today",
  "Upcoming",
  "No deadline",
];
function group(age: number | null) {
  return age === null
    ? 7
    : age < 0
      ? 6
      : age === 0
        ? 5
        : age <= 30
          ? 2
          : age <= 60
            ? 3
            : 4;
}
function download(name: string, values: (string | number)[][]) {
  const url = URL.createObjectURL(
    new Blob([values.map((row) => row.join(",")).join("\r\n")], {
      type: "text/csv;charset=utf-8",
    }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = name + ".csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
type Props = { d: Data; show: (r: Rental) => void };
export function Performance({ d, show }: Props) {
  const [data, set] = useState<Snapshot>();
  const [error, fail] = useState("");
  useEffect(() => {
    let live = true;
    call("performance")
      .then((result) => {
        if (live) {
          set(result);
          fail("");
        }
      })
      .catch((e) => {
        if (live) fail(e.message);
      });
    return () => {
      live = false;
    };
  }, [d]);
  if (error) return <p role="alert">{error} Use Refresh to retry.</p>;
  if (!data) return <p role="status">Loading reports…</p>;
  return <Results data={data} d={d} show={show} />;
}
function Results({ data, d, show }: Props & { data: Snapshot }) {
  const today = day(data.asOf);
  const first = today.slice(0, 7) + "-01";
  const [from, start] = useState(first);
  const [to, end] = useState(today);
  const [tab, choose] = useState(0);
  const [sort, order] = useState("Space number");
  const [space, find] = useState("");
  const [age, filter] = useState(0);
  const [selected, expand] = useState(0);
  const [making, make] = useState<"full" | "filtered">(),
    [pdfNote, notePdf] = useState(""),
    [pdfError, failPdf] = useState("");
  const error =
    !from || !to || from > to || to > today
      ? "Choose a start date through today in chronological order."
      : to >= anniversary(from.slice(0, 7) + "-01", 36)
        ? "Select up to 36 calendar months."
        : "";
  const report = useMemo(
    () => performanceReport(data, error ? first : from, error ? today : to),
    [data, from, to, error, first, today],
  );
  const { months, totals, balances, tenders } = report;
  const duration = totals.end - totals.start;
  const capacity = duration * data.spaces.length;
  const spaces = report.spaces
    .filter((s) => !space || s.id === Number(space))
    .sort((a, b) =>
      sort === "Net receipts"
        ? b.receipts - a.receipts
        : sort === "Agreed charges"
          ? b.charges - a.charges
          : sort === "Most occupied"
            ? b.occupied - a.occupied
            : sort === "Least occupied"
              ? a.occupied - b.occupied
              : a.id - b.id,
    );
  const overdue = balances.filter((b) => (b.age || 0) > 0);
  const list = balances.filter(
    (b) => !age || (age === 1 ? (b.age || 0) > 0 : group(b.age) === age),
  );
  const sum = (rows: typeof list) => rows.reduce((n, b) => n + b.amount, 0);
  const max = Math.max(
    1,
    ...months.flatMap((m) => [m.charges, Math.abs(m.receipts)]),
  );
  function open(id: number) {
    const r = d.rentals.find((x) => x.id === id);
    if (r) show(r);
  }
  function exportRows() {
    const header = [
      "Agreed charges USD",
      "Net receipts USD",
      "Checked-in occupancy",
      "Leased capacity",
    ];
    const name =
      "GT-" +
      tabs[tab].replace(" ", "-") +
      "-" +
      (tab === 2 ? today : from + "-" + to);
    if (tab === 0)
      download(name, [
        ["Month", "From", "Through", ...header, "Expenses USD", "Net cash USD"],
        ...months.map((m) => {
          const cap = (m.end - m.start) * data.spaces.length;
          return [
            m.label.slice(0, 7),
            m.label < from ? from : m.label,
            anniversary(m.label, 1, -1) > to ? to : anniversary(m.label, 1, -1),
            amount(m.charges),
            amount(m.receipts),
            pct(m.occupied, cap),
            pct(m.leased, cap),
            amount(m.expenses),
            amount(m.receipts - m.expenses),
          ];
        }),
      ]);
    if (tab === 1)
      download(name, [
        ["Space", ...header, "Checked-in hours", "Leased hours"],
        ...spaces.map((s) => [
          s.id,
          amount(s.charges),
          amount(s.receipts),
          pct(s.occupied, duration),
          pct(s.leased, duration),
          (s.occupied / 3600000).toFixed(2),
          (s.leased / 3600000).toFixed(2),
        ]),
      ]);
    if (tab === 2)
      download(name, [
        [
          "Invoice",
          "Confirmation",
          "Current space",
          "Due",
          "Days overdue",
          "Open USD",
        ],
        ...list.map((b) => [
          b.invoice,
          confirmationNumber(b.rental),
          b.space,
          b.due || "",
          b.age === null ? "" : Math.max(b.age, 0),
          amount(b.amount),
        ]),
      ]);
  }
  async function downloadPdf(selection?: PdfSelection) {
    if (making || (error && selection?.kind !== "outstanding")) return;
    make(selection ? "filtered" : "full");
    notePdf("");
    failPdf("");
    try {
      const { file, pages } = await renderReportPdf(report, {
        from,
        to,
        count: data.spaces.length,
        asOf: data.asOf,
        preparedBy: d.employees.find((e) => e.id === d.me)?.name,
        selection,
      });
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url;
      link.download = file.name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      notePdf("Downloaded " + file.name + " · " + pages + " pages");
    } catch (e) {
      failPdf("The PDF could not be created. " + (e as Error).message);
    } finally {
      make(undefined);
    }
  }
  const admin = d.employees.some((e) => e.id === d.me && e.role === "admin");
  const employeeTab = admin && tab === 3;
  const navigation = (
    <div className="cashTabs">
      {(admin ? [...tabs, "Admin reports"] : tabs).map((v, i) => (
        <button key={v} aria-pressed={tab === i} onClick={() => choose(i)}>
          {v}
        </button>
      ))}
      {!employeeTab && (
        <span className="exports">
          <button disabled={!!error && tab !== 2} onClick={exportRows}>
            <Download size={16} /> Export CSV
          </button>
          <button disabled={!!error || !!making} onClick={() => downloadPdf()}>
            <FileDown size={16} />{" "}
            {making === "full" ? "Preparing PDF…" : "Download full PDF"}
          </button>
          {tab !== 0 && (
            <button
              disabled={!!making || (tab === 1 && !!error)}
              onClick={() =>
                downloadPdf(
                  tab === 1
                    ? { kind: "spaces", rows: spaces, sort }
                    : { kind: "outstanding", rows: list, age: ages[age] },
                )
              }
            >
              <FileDown size={16} />{" "}
              {making === "filtered"
                ? "Preparing PDF…"
                : "Download filtered PDF"}
            </button>
          )}
        </span>
      )}
    </div>
  );
  if (employeeTab)
    return (
      <div className="performance">
        {navigation}
        <EmployeeReport d={d} show={show} today={today} />
      </div>
    );
  return (
    <div className="performance">
      {navigation}
      {pdfError && <p role="alert">{pdfError}</p>}
      <p role="status" className="pdfNote">
        {pdfNote}
      </p>
      {tab === 2 && (
        <small>
          Dates apply only to the full PDF. Filter outstanding invoices by age
          below.
        </small>
      )}
      <div className="rangeBar">
        <label>
          From
          <input
            type="date"
            max={today}
            value={from}
            onChange={(e) => start(e.target.value)}
          />
        </label>
        <label>
          Through
          <input
            type="date"
            max={today}
            value={to}
            onChange={(e) => end(e.target.value)}
          />
        </label>
        <button
          onClick={() => {
            start(first);
            end(today);
          }}
        >
          This month
        </button>
        <button
          onClick={() => {
            start(anniversary(first, -1));
            end(anniversary(first, 0, -1));
          }}
        >
          Last month
        </button>
        <button
          onClick={() => {
            start(anniversary(first, -5));
            end(today);
          }}
        >
          6 months
        </button>
        <button
          onClick={() => {
            start(first.slice(0, 4) + "-01-01");
            end(today);
          }}
        >
          Year to date
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {tab !== 2 ? (
        <>
          {!error && (
            <>
              <div className="performanceStats">
                <div>
                  Agreed charges<b>{dollars(totals.charges)}</b>
                  <small>Periods starting in range</small>
                </div>
                <div>
                  Net receipts<b>{dollars(totals.receipts)}</b>
                  <small>After refunds and corrections</small>
                </div>
                <div>
                  Net cash<b>{dollars(totals.receipts - totals.expenses)}</b>
                  <small>After {dollars(totals.expenses)} expenses</small>
                </div>
                <div>
                  Checked-in occupancy<b>{pct(totals.occupied, capacity)}</b>
                  <small>{pct(totals.leased, capacity)} held by leases</small>
                </div>
              </div>
              {tab === 0 ? (
                <section>
                  <h2>Monthly performance</h2>
                  <small>
                    Based on recorded activity. Dates without records count as
                    zero.
                  </small>
                  <div className="trendKey" style={{ marginTop: 12 }}>
                    <span>Agreed charges</span>
                    <span>Net receipts</span>
                  </div>
                  <div className="trendRows">
                    {months.map((m) => (
                      <div key={m.label}>
                        <b>{month(m.label)}</b>
                        <div>
                          <i style={{ width: (100 * m.charges) / max + "%" }} />
                          <i
                            className={m.receipts < 0 ? "negative" : ""}
                            style={{
                              width: (100 * Math.abs(m.receipts)) / max + "%",
                            }}
                          />
                        </div>
                        <span>
                          {dollars(m.charges)}
                          <br />
                          {dollars(m.receipts)}
                        </span>
                      </div>
                    ))}
                  </div>
                  <div
                    className="tableScroll"
                    role="region"
                    aria-label="Monthly financial and utilization figures"
                    tabIndex={0}
                  >
                    <table>
                      <thead>
                        <tr>
                          {[
                            "Month",
                            "Agreed charges",
                            "Net receipts",
                            "Expenses",
                            "Net cash",
                            "Occupied",
                            "Leased",
                          ].map((v) => (
                            <th key={v}>{v}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {months.map((m) => {
                          const cap = (m.end - m.start) * data.spaces.length;
                          return (
                            <tr key={m.label}>
                              <th>{month(m.label)}</th>
                              <td>{dollars(m.charges)}</td>
                              <td>{dollars(m.receipts)}</td>
                              <td>{dollars(m.expenses)}</td>
                              <td>{dollars(m.receipts - m.expenses)}</td>
                              <td>
                                <meter value={m.occupied} max={cap || 1} />{" "}
                                {pct(m.occupied, cap)}
                              </td>
                              <td>{pct(m.leased, cap)}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <p>
                    Net receipts ·{" "}
                    {Object.entries(tenders)
                      .map(([k, v]) => k + " " + dollars(v))
                      .join(" / ")}
                  </p>
                  <Utilization
                    key={from + to}
                    report={report}
                    count={data.spaces.length}
                  />
                </section>
              ) : (
                <section>
                  <h2>Space performance</h2>
                  <div className="rangeBar">
                    <label>
                      Space number
                      <input
                        type="search"
                        inputMode="numeric"
                        value={space}
                        placeholder="All spaces"
                        onChange={(e) => find(e.target.value)}
                      />
                    </label>
                    <label>
                      Sort by
                      <select
                        value={sort}
                        onChange={(e) => order(e.target.value)}
                      >
                        {[
                          "Space number",
                          "Agreed charges",
                          "Net receipts",
                          "Most occupied",
                          "Least occupied",
                        ].map((o) => (
                          <option key={o}>{o}</option>
                        ))}
                      </select>
                    </label>
                    <small>
                      {spaces.length} spaces · totals above cover the entire lot
                    </small>
                  </div>
                  <div className="spaceLine spaceLabels">
                    <b>Space</b>
                    <b>Agreed charges</b>
                    <b>Net receipts</b>
                    <b>Occupied</b>
                    <b>Leased</b>
                  </div>
                  {spaces.map((s) => (
                    <div key={s.id}>
                      <button
                        className="spaceLine"
                        aria-expanded={selected === s.id}
                        onClick={() => expand(selected === s.id ? 0 : s.id)}
                      >
                        <b>#{s.id}</b>
                        <span>{dollars(s.charges)}</span>
                        <span>{dollars(s.receipts)}</span>
                        <span>{pct(s.occupied, duration)}</span>
                        <span>{pct(s.leased, duration)}</span>
                      </button>
                      {selected === s.id && (
                        <div className="spaceBreakdown">
                          {(s.occupied / 3600000).toFixed(1)} checked-in hours ·{" "}
                          {(s.leased / 3600000).toFixed(1)} leased hours
                          <small>
                            {s.rentals.size
                              ? "Related stays"
                              : "No recorded activity"}
                          </small>
                          {[...s.rentals].map((id) => (
                            <button key={id} onClick={() => open(id)}>
                              {confirmationNumber(id)}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </section>
              )}
              <details>
                <summary>How these figures are calculated</summary>
                <p>
                  Dates use Eastern time, including the first and last days.
                  Partial months include only selected dates through the latest
                  refresh. Agreed charges count each priced parking period once
                  at its start, including confirmed reservations. A lease counts
                  once and monthly renewals count separately. Cancelled stays
                  and no-shows are excluded from charges.
                </p>
                <p>
                  Receipts include advances and retained payments by transaction
                  date. Refunds and corrections reduce the original space’s
                  receipts on the adjustment date. Charges use the space at the
                  start of each period. Earlier records without move history use
                  the recorded assignment. Net cash subtracts expenses. This is
                  a cash activity report, not a profit statement.
                </p>
                <p>
                  Occupancy measures checked-in hours across all{" "}
                  {data.spaces.length} spaces, including time temporarily away.
                  Moves split hours between spaces. Lease holds are shown
                  separately. Blocked spaces remain in the capacity denominator.
                </p>
              </details>
            </>
          )}
        </>
      ) : (
        <>
          <p>Current balances across all dates · {time(data.asOf)} Eastern</p>
          <div className="performanceStats">
            <div>
              Outstanding<b>{dollars(sum(balances))}</b>
              <small>{balances.length} invoices</small>
            </div>
            <div>
              Overdue<b>{dollars(sum(overdue))}</b>
              <small>{overdue.length} invoices</small>
            </div>
            <div>
              Due today
              <b>{dollars(sum(balances.filter((b) => b.age === 0)))}</b>
            </div>
            <div>
              Price pending<b>{report.unpriced}</b>
              <small>Excluded from balances</small>
            </div>
          </div>
          <section>
            <div className="rangeBar">
              <label>
                Invoice age
                <select value={age} onChange={(e) => filter(+e.target.value)}>
                  {ages.map((label, i) => (
                    <option key={label} value={i}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <b>
                {list.length} invoices · {dollars(sum(list))}
              </b>
            </div>
            {list.map((b) => (
              <button
                key={b.invoice}
                className="row"
                onClick={() => open(b.rental)}
              >
                <span>
                  {b.invoice} · #{b.space}
                  <small>{confirmationNumber(b.rental)}</small>
                </span>
                <span>
                  {b.due && calendarDate(b.due)}
                  <small>
                    {b.age && b.age > 0
                      ? b.age + " days overdue"
                      : ages[group(b.age)]}
                  </small>
                </span>
                <b>{dollars(b.amount)}</b>
              </button>
            ))}
            {!list.length && <p>No open invoices in this group.</p>}
          </section>
        </>
      )}
      <small>Updated {time(data.asOf)} Eastern · USD</small>
    </div>
  );
}

function Utilization({
  report,
  count,
}: {
  report: ReturnType<typeof performanceReport>;
  count: number;
}) {
  const daily = report.days.length > 0;
  const points = daily ? report.days : report.months;
  const [index, select] = useState(points.length - 1);
  function label(i: number) {
    const m = points[i];
    const cap = (m.end - m.start) * count;
    return (
      (daily ? calendarDate(m.label) : month(m.label)) +
      " · " +
      pct(m.occupied, cap) +
      " checked in · " +
      pct(m.leased, cap) +
      " leased"
    );
  }
  return (
    <div className="usageChart">
      <h3>{daily ? "Daily" : "Monthly"} utilization</h3>
      <p aria-live="polite">{label(index)}</p>
      <div className="usagePlot">
        {points.map((m, i) => {
          const cap = (m.end - m.start) * count;
          return (
            <button
              key={m.label}
              title={label(i)}
              aria-label={label(i)}
              aria-pressed={index === i}
              onClick={() => select(i)}
              onFocus={() => select(i)}
            >
              <span
                style={{ height: (cap ? (100 * m.occupied) / cap : 0) + "%" }}
              />
              <span
                style={{ height: (cap ? (100 * m.leased) / cap : 0) + "%" }}
              />
              <small>
                {daily ? m.label.slice(8) : month(m.label).slice(0, 3)}
              </small>
            </button>
          );
        })}
      </div>
      <div className="trendKey">
        <span>Checked in</span>
        <span>Leased</span>
      </div>
    </div>
  );
}
