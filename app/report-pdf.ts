// Performance report as a designed, printable PDF. Built in the browser from
// the same figures as the Reports page (performance.ts); nothing is uploaded.
import {
  PDFDocument,
  StandardFonts,
  rgb,
  type PDFFont,
  type PDFImage,
  type PDFPage,
} from "pdf-lib";
import { logo } from "./brand";
import { calendarDate, confirmationNumber, day, time } from "./model";
import type { performanceReport } from "./performance";

type Report = ReturnType<typeof performanceReport>;
type Period = Report["months"][number];

// Same palette as invoices and receipts. The two series colors and the space
// ramp were checked for color-blind separation and contrast.
const ink = "#102e4b",
  muted = "#4a6277",
  teal = "#00766f",
  rule = "#d4e0e7",
  hair = "#e4ebef",
  track = "#eef3f6",
  charges = "#2f62c4",
  receipts = "#00897b",
  white = "#ffffff";
const ramp = [
  { fill: "#e6ecef", text: ink, label: "Not used" },
  { fill: "#cdeae4", text: ink, label: "Under 25%" },
  { fill: "#8ed0c3", text: ink, label: "25–49%" },
  { fill: "#3aa695", text: ink, label: "50–74%" },
  { fill: "#00756c", text: white, label: "75% or more" },
];

const W = 612,
  H = 792,
  M = 40,
  R = W - M,
  bottom = 748;

const color = (hex: string) =>
  rgb(
    parseInt(hex.slice(1, 3), 16) / 255,
    parseInt(hex.slice(3, 5), 16) / 255,
    parseInt(hex.slice(5), 16) / 255,
  );
const usd = (cents: number) =>
  (cents < 0 ? "-$" : "$") +
  (Math.abs(cents) / 100).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
const share = (part: number, whole: number) =>
  whole > 0 ? ((100 * part) / whole).toFixed(1) + "%" : "–";
const monthName = (label: string, style: "short" | "long" = "short") =>
  new Date(label.slice(0, 7) + "-15T12:00Z").toLocaleDateString("en-US", {
    month: style,
    year: "numeric",
    timeZone: "UTC",
  });

export function periodLabel(from: string, to: string) {
  const parts = (s: string) => {
    const d = new Date(s + "T12:00Z");
    return {
      y: d.getUTCFullYear(),
      m: d.toLocaleDateString("en-US", { month: "long", timeZone: "UTC" }),
      ms: d.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" }),
      d: d.getUTCDate(),
    };
  };
  const a = parts(from),
    b = parts(to);
  if (from === to) return `${a.m} ${a.d}, ${a.y}`;
  if (a.y === b.y && a.m === b.m) return `${a.m} ${a.d}–${b.d}, ${a.y}`;
  if (a.y === b.y) return `${a.ms} ${a.d} – ${b.ms} ${b.d}, ${a.y}`;
  return `${a.ms} ${a.d}, ${a.y} – ${b.ms} ${b.d}, ${b.y}`;
}

// Round an axis maximum up to 1, 2, 2.5 or 5 times a power of ten.
function niceMax(value: number) {
  if (value <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(value)));
  for (const s of [1, 2, 2.5, 5, 10]) if (s * p >= value) return s * p;
  return 10 * p;
}
// Round steps (1, 2, 2.5 or 5 times a power of ten) that always include zero.
function scale(lo: number, hi: number) {
  const step = niceMax(Math.max(hi - lo, 400) / 4);
  const max = Math.max(step, Math.ceil(hi / step) * step),
    min = Math.floor(lo / step) * step;
  const ticks: number[] = [];
  for (let v = min; v <= max + step / 2; v += step) ticks.push(v);
  return { max, min, ticks };
}
const compact = (cents: number) => {
  const d = cents / 100,
    a = Math.abs(d);
  const s =
    a >= 1e6
      ? (a / 1e6).toFixed(a >= 1e7 ? 0 : 1) + "M"
      : a >= 1e3
        ? (a / 1e3).toFixed(a >= 1e4 ? 0 : 1) + "k"
        : a.toFixed(0);
  return (d < 0 ? "-$" : "$") + s.replace(".0", "");
};

export type ReportPdf = { file: File; pages: number };

export type PdfSelection =
  | { kind: "spaces"; rows: Report["spaces"]; sort: string }
  | { kind: "outstanding"; rows: Report["balances"]; age: string };

// Drawing only: takes figures already calculated by performanceReport.
export async function renderReportPdf(
  report: Report,
  input: {
    from: string;
    to: string;
    asOf: string;
    count: number;
    preparedBy?: string;
    selection?: PdfSelection;
  },
): Promise<ReportPdf> {
  const { from, to, count, selection } = input;
  const { totals, months, days, balances, tenders } = report;
  const duration = totals.end - totals.start;
  const capacity = duration * count;
  const outstanding = selection?.kind === "outstanding";
  const period = outstanding
    ? "As of " + calendarDate(day(input.asOf))
    : periodLabel(from, to);
  const title = outstanding
    ? "Outstanding invoices"
    : selection
      ? "Space performance"
      : "Performance report";

  const pdf = await PDFDocument.create();
  pdf.setTitle("GT Parking | " + title + " " + period);
  pdf.setAuthor("GT Parking");
  pdf.setSubject(
    selection ? title : "Charges, receipts, occupancy and open balances",
  );
  pdf.setCreator("GT Parking");
  pdf.setLanguage("en-US");
  const regular = await pdf.embedFont(StandardFonts.Helvetica),
    bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const mark: PDFImage = await pdf.embedJpg(logo);

  let page: PDFPage = pdf.addPage([W, H]);
  let y = 0;

  // Helvetica covers Western European text; drop anything it cannot draw.
  const safe = (s: string, font: PDFFont) => {
    const str = s.replace(/[\r\n\t]+/g, " ").trim();
    try {
      font.widthOfTextAtSize(str, 10);
      return str;
    } catch {
      return [...str]
        .filter((ch) => {
          try {
            font.widthOfTextAtSize(ch, 10);
            return true;
          } catch {
            return false;
          }
        })
        .join("");
    }
  };
  const width = (s: string, size: number, strong = false) =>
    (strong ? bold : regular).widthOfTextAtSize(
      safe(s, strong ? bold : regular),
      size,
    );
  function text(
    value: string,
    x: number,
    baseline: number,
    o: {
      size?: number;
      strong?: boolean;
      fill?: string;
      align?: "left" | "right" | "center";
      max?: number;
    } = {},
  ) {
    const size = o.size ?? 9.5,
      font = o.strong ? bold : regular;
    const str = safe(value, font);
    if (!str) return;
    let w = font.widthOfTextAtSize(str, size);
    const scale = o.max && w > o.max ? o.max / w : 1;
    w *= scale;
    const left =
      o.align === "right" ? x - w : o.align === "center" ? x - w / 2 : x;
    page.drawText(str, {
      x: left,
      y: H - baseline,
      size: size * scale,
      font,
      color: color(o.fill ?? ink),
    });
  }
  function wrap(value: string, max: number, size: number, strong = false) {
    const lines: string[] = [];
    let line = "";
    for (const word of value.split(/\s+/)) {
      const next = line ? line + " " + word : word;
      if (line && width(next, size, strong) > max) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    if (line) lines.push(line);
    return lines;
  }
  function box(x: number, top: number, w: number, h: number, fill: string) {
    page.drawRectangle({
      x,
      y: H - top - h,
      width: w,
      height: h,
      color: color(fill),
    });
  }
  function hline(x1: number, x2: number, at: number, fill = rule, t = 0.75) {
    page.drawLine({
      start: { x: x1, y: H - at },
      end: { x: x2, y: H - at },
      thickness: t,
      color: color(fill),
    });
  }
  function vline(x: number, y1: number, y2: number, fill = rule) {
    page.drawLine({
      start: { x, y: H - y1 },
      end: { x, y: H - y2 },
      thickness: 0.75,
      color: color(fill),
    });
  }
  // A path in page coordinates measured from the top, as in SVG.
  const path = (d: string, fill: string) =>
    page.drawSvgPath(d, { x: 0, y: H, color: color(fill) });
  // Column with a rounded data end and a square baseline.
  function column(
    x: number,
    w: number,
    base: number,
    end: number,
    fill: string,
  ) {
    const h = Math.abs(base - end);
    if (h < 0.3) return;
    const r = Math.min(2.5, w / 2, h);
    const up = end < base;
    const tip = end,
      k = up ? r : -r;
    path(
      `M ${x} ${base} L ${x} ${tip + k} Q ${x} ${tip} ${x + r} ${tip} ` +
        `L ${x + w - r} ${tip} Q ${x + w} ${tip} ${x + w} ${tip + k} L ${x + w} ${base} Z`,
      fill,
    );
  }
  // Horizontal bar with a rounded end.
  function bar(x: number, top: number, w: number, h: number, fill: string) {
    if (w < 0.3) return;
    const r = Math.min(h / 2, w);
    path(
      `M ${x} ${top} L ${x + w - r} ${top} Q ${x + w} ${top} ${x + w} ${top + r} ` +
        `L ${x + w} ${top + h - r} Q ${x + w} ${top + h} ${x + w - r} ${top + h} L ${x} ${top + h} Z`,
      fill,
    );
  }
  function rounded(x: number, top: number, w: number, h: number, fill: string) {
    const r = Math.min(3, w / 2, h / 2);
    path(
      `M ${x + r} ${top} L ${x + w - r} ${top} Q ${x + w} ${top} ${x + w} ${top + r} ` +
        `L ${x + w} ${top + h - r} Q ${x + w} ${top + h} ${x + w - r} ${top + h} ` +
        `L ${x + r} ${top + h} Q ${x} ${top + h} ${x} ${top + h - r} ` +
        `L ${x} ${top + r} Q ${x} ${top} ${x + r} ${top} Z`,
      fill,
    );
  }
  function swatch(x: number, baseline: number, fill: string, label: string) {
    rounded(x, baseline - 7, 8, 8, fill);
    text(label, x + 12, baseline, { size: 8, fill: muted });
    return x + 12 + width(label, 8) + 14;
  }
  function legend(items: [string, string][], baseline: number) {
    const total = items.reduce((n, [, l]) => n + 12 + width(l, 8) + 14, -14);
    let x = R - total;
    for (const [fill, label] of items) x = swatch(x, baseline, fill, label);
  }

  function newPage() {
    page = pdf.addPage([W, H]);
    box(0, 0, W, 4, ink);
    box(452, 0, 160, 4, teal);
    text("GT Truck Parking", M, 30, { size: 9, strong: true });
    text(title + " · " + period, R, 30, {
      size: 9,
      fill: muted,
      align: "right",
    });
    hline(M, R, 42);
    y = 66;
  }
  const ensure = (h: number) => {
    if (y + h > bottom) newPage();
  };
  function heading(title: string, note?: string) {
    text(title, M, y, { size: 13, strong: true });
    if (note) {
      for (const [i, line] of wrap(note, R - M, 8).entries())
        text(line, M, y + 15 + i * 11, { size: 8, fill: muted });
      y += 15 + wrap(note, R - M, 8).length * 11;
    } else y += 8;
    y += 12;
  }

  // ---- Page 1 header and headline figures ----
  box(0, 0, W, 6, ink);
  box(452, 0, 160, 6, teal);
  page.drawImage(mark, { x: M, y: H - 30 - 60, width: 120, height: 60 });
  text(title, R, 56, {
    size: 24,
    strong: true,
    align: "right",
  });
  text(period, R, 77, { size: 12, align: "right" });
  text(
    "Figures through " +
      time(input.asOf).replace(" · ", ", ") +
      " Eastern" +
      (input.preparedBy ? " · Prepared by " + input.preparedBy : ""),
    R,
    93,
    { size: 8.5, fill: muted, align: "right", max: 360 },
  );
  hline(M, R, 110);
  if (selection) {
    y = 138;
    if (selection.kind === "spaces") {
      spaceTable(
        "Selected spaces",
        "Sorted by " +
          selection.sort.toLowerCase() +
          " · " +
          selection.rows.length +
          " of " +
          count +
          " spaces",
        selection.rows,
      );
      return finish(
        "GT-Spaces-" +
          (selection.rows.length === 1 ? selection.rows[0].id + "-" : "") +
          from +
          "-to-" +
          to +
          ".pdf",
      );
    }
    const rows = selection.rows;
    const total = rows.reduce((sum, row) => sum + row.amount, 0);
    invoiceTable(
      "Invoice age · " + selection.age,
      rows.length + " invoices · " + usd(total) + " open across all dates",
      rows,
    );
    return finish(
      "GT-Outstanding-" +
        selection.age.replace(/[^a-z0-9]+/gi, "-") +
        "-" +
        day(input.asOf) +
        ".pdf",
    );
  }
  const tiles: [string, string, string][] = [
    ["Agreed charges", usd(totals.charges), "Periods starting in range"],
    ["Net receipts", usd(totals.receipts), "After refunds and corrections"],
    [
      "Net cash",
      usd(totals.receipts - totals.expenses),
      "After " + usd(totals.expenses) + " expenses",
    ],
    [
      "Checked-in occupancy",
      share(totals.occupied, capacity),
      share(totals.leased, capacity) + " held by leases",
    ],
  ];
  const tileW = (R - M) / 4;
  tiles.forEach(([label, value, note], i) => {
    const x = M + i * tileW + (i ? 14 : 0);
    if (i) vline(M + i * tileW, 122, 180);
    text(label, x, 136, { size: 8.5, fill: muted });
    text(value, x, 160, { size: 19, strong: true, max: tileW - 18 });
    text(note, x, 176, { size: 7.5, fill: muted, max: tileW - 18 });
  });
  hline(M, R, 192);
  y = 222;

  // ---- Charges and receipts over time ----
  const daily = days.length > 0;
  const points: Period[] = daily ? days : months;
  const xLabel = (p: Period, i: number) =>
    daily
      ? String(Number(p.label.slice(8)))
      : monthName(p.label).slice(0, 3) +
        (i === 0 || p.label.slice(5, 7) === "01"
          ? " ’" + p.label.slice(2, 4)
          : "");
  function columns(
    title: string,
    note: string,
    series: [string, string, (p: Period) => number][],
    axis: {
      max: number;
      min: number;
      ticks: number[];
      label: (v: number) => string;
    },
    empty: string,
    plotH = 150,
  ) {
    ensure(100 + plotH);
    const top = y;
    text(title, M, y, { size: 13, strong: true });
    legend(
      series.map(([fill, label]) => [fill, label]),
      y,
    );
    text(note, M, y + 15, { size: 8, fill: muted, max: R - M });
    y += 34;
    const plotTop = y,
      base = (v: number) =>
        plotTop + plotH - ((v - axis.min) / (axis.max - axis.min)) * plotH;
    const left = M + 40;
    for (const t of axis.ticks) {
      hline(left, R, base(t), t === 0 ? "#b9c7d0" : hair, t === 0 ? 0.9 : 0.6);
      text(axis.label(t), left - 6, base(t) + 3, {
        size: 7.5,
        fill: muted,
        align: "right",
      });
    }
    const slot = (R - left) / Math.max(points.length, 1);
    const n = series.length;
    const barW = Math.max(1.5, Math.min(12, (slot * 0.72 - (n - 1) * 1.5) / n));
    const groupW = n * barW + (n - 1) * 1.5;
    const every = Math.ceil(points.length / (daily ? 31 : 18));
    let any = false;
    points.forEach((p, i) => {
      const x0 = left + i * slot + (slot - groupW) / 2;
      series.forEach(([fill, , value], j) => {
        const v = value(p);
        if (v) any = true;
        column(x0 + j * (barW + 1.5), barW, base(0), base(v), fill);
      });
      if (i % every === 0)
        text(xLabel(p, i), left + i * slot + slot / 2, plotTop + plotH + 13, {
          size: 7,
          fill: muted,
          align: "center",
        });
    });
    if (!any)
      text(empty, left + (R - left) / 2, plotTop + plotH / 2, {
        size: 9,
        fill: muted,
        align: "center",
      });
    y = top + 34 + plotH + 38;
  }

  const money = points.flatMap((p) => [p.charges, p.receipts]);
  columns(
    "Charges and receipts by " + (daily ? "day" : "month"),
    "Agreed charges count once at the start of each priced period. Net receipts are payments by transaction date, after refunds and corrections.",
    [
      [charges, "Agreed charges", (p) => p.charges],
      [receipts, "Net receipts", (p) => p.receipts],
    ],
    {
      ...scale(Math.min(0, ...money), Math.max(0, ...money)),
      label: compact,
    },
    "No charges or receipts in this period.",
    190,
  );

  // ---- Payment methods and open balances, side by side ----
  ensure(290);
  const colW = (R - M - 28) / 2,
    rightX = M + colW + 28;
  const top = y;
  text("Payments by method", M, y, { size: 13, strong: true });
  text("Share of payments before refunds and corrections", M, y + 15, {
    size: 8,
    fill: muted,
  });
  const methods = Object.entries(report.collections).sort(
    (a, b) => b[1] - a[1],
  );
  const gross = methods.reduce((n, [, value]) => n + value, 0);
  let ly = y + 40;
  for (const [name, value] of methods) {
    text(name, M, ly, { size: 9.5, strong: true });
    text(share(value, gross), M + 88, ly, { size: 8.5, fill: muted });
    text(usd(value), M + colW, ly, { size: 9.5, align: "right" });
    rounded(M, ly + 6, colW, 7, track);
    if (value > 0) bar(M, ly + 6, (colW * value) / gross, 7, receipts);
    text(
      "Refunds and corrections " +
        usd(tenders[name] - value) +
        "   ·   Net " +
        usd(tenders[name]),
      M,
      ly + 25,
      { size: 8, fill: muted, max: colW },
    );
    ly += 47;
  }

  const sum = (rows: typeof balances) => rows.reduce((n, b) => n + b.amount, 0);
  const groups: [string, typeof balances][] = [
    ["Overdue 61+ days", balances.filter((b) => (b.age ?? 0) > 60)],
    [
      "Overdue 31–60 days",
      balances.filter((b) => (b.age ?? 0) > 30 && (b.age ?? 0) <= 60),
    ],
    [
      "Overdue 1–30 days",
      balances.filter((b) => (b.age ?? 0) > 0 && (b.age ?? 0) <= 30),
    ],
    ["Due today", balances.filter((b) => b.age === 0)],
    ["Upcoming", balances.filter((b) => b.age !== null && b.age < 0)],
    ["No due date", balances.filter((b) => b.age === null)],
  ];
  text("What customers owe", rightX, top, { size: 13, strong: true });
  text("Current balances across all dates", rightX, top + 15, {
    size: 8,
    fill: muted,
  });
  text(usd(sum(balances)), rightX, top + 44, { size: 19, strong: true });
  text(
    balances.length +
      (balances.length === 1 ? " open invoice" : " open invoices"),
    R,
    top + 44,
    { size: 8.5, fill: muted, align: "right" },
  );
  let ry = top + 64;
  for (const [label, rows] of groups) {
    hline(rightX, R, ry - 10, hair, 0.6);
    const none = !rows.length;
    text(label, rightX, ry + 2, { size: 9, fill: none ? muted : ink });
    text(none ? "–" : String(rows.length), rightX + colW - 86, ry + 2, {
      size: 8.5,
      fill: muted,
      align: "right",
    });
    text(none ? "$0.00" : usd(sum(rows)), R, ry + 2, {
      size: 9,
      strong: !none && label.startsWith("Overdue"),
      fill: none ? muted : ink,
      align: "right",
    });
    ry += 19;
  }
  if (report.unpriced)
    text(
      report.unpriced === 1
        ? "1 stay has no agreed price yet and is not included."
        : report.unpriced +
            " stays have no agreed price yet and are not included.",
      rightX,
      ry + 4,
      { size: 7.5, fill: muted, max: colW },
    );
  y = Math.max(ly, ry + 16) + 18;

  // ---- Occupancy over time ----
  columns(
    "Occupancy by " + (daily ? "day" : "month"),
    `Share of the time across all ${count} spaces with a checked-in truck, including time temporarily away, and share held by leases.`,
    [
      [receipts, "Checked in", (p) => pctOf(p, "occupied")],
      [charges, "Leased", (p) => pctOf(p, "leased")],
    ],
    {
      max: 100,
      min: 0,
      ticks: [0, 25, 50, 75, 100],
      label: (v) => v + "%",
    },
    "No checked-in or leased time in this period.",
  );
  function pctOf(p: Period, field: "occupied" | "leased") {
    const cap = (p.end - p.start) * count;
    return cap > 0 ? (100 * p[field]) / cap : 0;
  }

  // ---- The lot, space by space ----
  const cols = 13,
    gap = 4,
    cellW = (R - M - (cols - 1) * gap) / cols,
    cellH = 30,
    rows = Math.ceil(count / cols);
  ensure(60 + rows * (cellH + gap));
  text("Where trucks parked", M, y, { size: 13, strong: true });
  text(
    "Share of the period each space had a checked-in truck. Moves split time between spaces.",
    M,
    y + 15,
    { size: 8, fill: muted, max: R - M },
  );
  let lx = M;
  for (const step of ramp) lx = swatch(lx, y + 33, step.fill, step.label);
  y += 46;
  const bins = (v: number) =>
    v <= 0 ? 0 : v < 25 ? 1 : v < 50 ? 2 : v < 75 ? 3 : 4;
  const bySpace = [...report.spaces].sort((a, b) => a.id - b.id);
  bySpace.forEach((s, i) => {
    const x = M + (i % cols) * (cellW + gap),
      t = y + Math.floor(i / cols) * (cellH + gap);
    const pct = duration > 0 ? (100 * s.occupied) / duration : 0;
    const step = ramp[bins(pct)];
    rounded(x, t, cellW, cellH, step.fill);
    text(String(s.id), x + cellW / 2, t + 13, {
      size: 8.5,
      strong: true,
      fill: step.text,
      align: "center",
    });
    const label = pct <= 0 ? "–" : pct < 1 ? "<1%" : Math.round(pct) + "%";
    text(label, x + cellW / 2, t + 24, {
      size: 6.5,
      fill: step.text,
      align: "center",
    });
  });
  y += rows * (cellH + gap) + 26;

  // ---- Tables ----
  type Cell = string | { v: string; strong?: boolean; fill?: string };
  function table(
    title: string,
    note: string | undefined,
    head: string[],
    widths: number[],
    body: Cell[][],
    empty: string,
    foot?: Cell[],
  ) {
    ensure(64 + Math.min(body.length, 3) * 18);
    heading(title, note);
    const xs = widths.reduce<number[]>(
      (acc, w, i) => [...acc, (acc[i - 1] ?? M) + (i ? widths[i - 1] : 0)],
      [],
    );
    const header = () => {
      head.forEach((h, i) =>
        text(h, i ? xs[i] + widths[i] : xs[i], y, {
          size: 7.5,
          strong: true,
          fill: muted,
          align: i ? "right" : "left",
        }),
      );
      hline(M, R, y + 6);
      y += 20;
    };
    header();
    if (!body.length) {
      text(empty, M, y, { size: 9, fill: muted });
      y += 22;
      return;
    }
    const draw = (row: Cell[], strong = false) => {
      row.forEach((cell, i) => {
        const c = typeof cell === "string" ? { v: cell } : cell;
        text(c.v, i ? xs[i] + widths[i] : xs[i], y, {
          size: 9,
          strong: strong || c.strong,
          fill: c.fill ?? ink,
          align: i ? "right" : "left",
          max: widths[i] - 6,
        });
      });
    };
    for (const row of body) {
      if (y + 18 > bottom) {
        newPage();
        text(title + " (continued)", M, y, { size: 11, strong: true });
        y += 20;
        header();
      }
      draw(row);
      hline(M, R, y + 7, hair, 0.5);
      y += 18;
    }
    if (foot) {
      hline(M, R, y - 11 + 0.5, "#b9c7d0", 0.9);
      draw(foot, true);
      y += 18;
    }
    y += 14;
  }

  const active = report.spaces
    .filter((s) => s.charges || s.receipts || s.occupied || s.leased)
    .sort((a, b) => b.receipts - a.receipts || b.charges - a.charges)
    .slice(0, 10);
  spaceTable("Top spaces by receipts", undefined, active);

  function spaceTable(
    label: string,
    note: string | undefined,
    rows: Report["spaces"],
  ) {
    table(
      label,
      note,
      [
        "Space",
        "Agreed charges",
        "Net receipts",
        "Occupied",
        "Leased",
        "Stays",
      ],
      [92, 98, 98, 82, 82, 80],
      rows.map((s) => [
        { v: "#" + s.id, strong: true },
        usd(s.charges),
        usd(s.receipts),
        share(s.occupied, duration),
        share(s.leased, duration),
        String(s.rentals.size),
      ]),
      "No space activity in this period.",
    );
  }

  table(
    "Monthly figures",
    "Partial months include only the selected dates.",
    [
      "Month",
      "Agreed charges",
      "Net receipts",
      "Expenses",
      "Net cash",
      "Occupied",
      "Leased",
    ],
    [92, 82, 82, 70, 76, 65, 65],
    months.map((m) => {
      const cap = (m.end - m.start) * count;
      return [
        monthName(m.label, "long"),
        usd(m.charges),
        usd(m.receipts),
        usd(m.expenses),
        usd(m.receipts - m.expenses),
        share(m.occupied, cap),
        share(m.leased, cap),
      ];
    }),
    "No months in this period.",
    months.length > 1
      ? [
          "Total",
          usd(totals.charges),
          usd(totals.receipts),
          usd(totals.expenses),
          usd(totals.receipts - totals.expenses),
          share(totals.occupied, capacity),
          share(totals.leased, capacity),
        ]
      : undefined,
  );

  const overdue = balances.filter((b) => (b.age ?? 0) > 0);
  const shown = overdue.slice(0, 15);
  invoiceTable(
    "Overdue invoices",
    "Oldest first. Open the stay in GT Parking to record a payment.",
    shown,
  );

  function invoiceTable(label: string, note: string, rows: Report["balances"]) {
    table(
      label,
      note,
      ["Invoice", "Confirmation", "Space", "Due", "Days overdue", "Open"],
      [110, 96, 60, 92, 82, 92],
      rows.map((b) => [
        { v: b.invoice, strong: true },
        confirmationNumber(b.rental),
        "#" + b.space,
        b.due ? calendarDate(b.due) : "No deadline",
        b.age === null ? "–" : String(Math.max(0, b.age)),
        usd(b.amount),
      ]),
      outstanding ? "No invoices in this group." : "No overdue invoices.",
    );
  }
  if (overdue.length > shown.length) {
    const rest = overdue.slice(shown.length);
    text(
      `${rest.length} more overdue ${rest.length === 1 ? "invoice" : "invoices"} totaling ${usd(sum(rest))} are listed on the Outstanding tab.`,
      M,
      y - 6,
      { size: 8, fill: muted },
    );
    y += 24;
  }

  const notes = [
    "Dates use Eastern time and include the first and last days. Partial months include only selected dates through the latest refresh. Agreed charges count each priced parking period once at its start, including confirmed reservations. A lease counts once and monthly renewals count separately. Cancelled stays and no-shows are excluded.",
    "Receipts include advances and retained payments by transaction date. Refunds and corrections reduce the original space's receipts on the adjustment date. Net cash subtracts recorded expenses. This is a cash activity report, not a profit statement.",
    `Occupancy measures checked-in hours across all ${count} spaces, including time temporarily away. Lease holds are shown separately, and blocked spaces stay in the total. Open balances use current amounts across all dates; the difference between charges and receipts in a period does not show what customers owe.`,
  ];
  const noteLines = notes.map((n) => wrap(n, R - M, 8));
  ensure(40 + noteLines.reduce((n, l) => n + l.length * 11 + 6, 0));
  heading("How these figures are calculated");
  for (const lines of noteLines) {
    for (const line of lines) {
      text(line, M, y, { size: 8, fill: muted });
      y += 11;
    }
    y += 6;
  }

  return finish("GT-Performance-" + from + "-to-" + to + ".pdf");

  async function finish(name: string): Promise<ReportPdf> {
    // ---- Footers, once the page count is known ----
    const pages = pdf.getPages();
    pages.forEach((p, i) => {
      page = p;
      hline(M, R, 762, rule, 0.6);
      text(
        "GT Truck Parking · " +
          title +
          " · " +
          period +
          " · Internal use, keep private",
        M,
        776,
        { size: 7.5, fill: muted, max: 420 },
      );
      text("Page " + (i + 1) + " of " + pages.length, R, 776, {
        size: 7.5,
        fill: muted,
        align: "right",
      });
    });

    return {
      file: new File([new Uint8Array(await pdf.save())], name, {
        type: "application/pdf",
      }),
      pages: pages.length,
    };
  }
}
