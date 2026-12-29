import { activeCharges, chargeTotal, discountTotal } from "./model";
import { PDFDocument, StandardFonts, rgb, type PDFPage } from "pdf-lib";
import { logo } from "./brand";
import {
  billingPeriods,
  bookingNames,
  calendarDate,
  confirmationNumber,
  day,
  outDate,
  ledger,
  money,
  time,
  type Data,
  type Rental,
} from "./model";

export type Kind = "Invoice" | "Receipt" | "Confirmation" | "Cancellation";
export const kindName = (kind: Kind) =>
  kind === "Cancellation" ? "cancellation letter" : kind.toLowerCase();
export type CustomerDocument = {
  file: File;
  pages: string[];
  title: string;
  number: string;
  phone: string;
  officeEmail: string;
  summary: string;
};
const officeEmail = "gt.businessgroupfl@gmail.com";
const phone = "(864) 524-8244";
const ink = "#102e4b",
  muted = "#4a6277",
  teal = "#00766f",
  pale = "#eff5f8",
  white = "#ffffff",
  line = "#d4e0e7";
const color = (hex: string) =>
  rgb(
    parseInt(hex.slice(1, 3), 16) / 255,
    parseInt(hex.slice(3, 5), 16) / 255,
    parseInt(hex.slice(5), 16) / 255,
  );
const cents = (values: number[]) =>
  values.reduce((s, v) => s + Math.round(v * 100), 0) / 100;
// Lists spaces compactly, such as 12, 14–16.
export function spaceRanges(ids: number[]) {
  const sorted = [...new Set(ids)].sort((a, b) => a - b);
  const out: string[] = [];
  for (let i = 0; i < sorted.length; i++) {
    let j = i;
    while (sorted[j + 1] === sorted[j] + 1) j++;
    out.push(sorted[i] + (j > i ? "–" + sorted[j] : ""));
    i = j;
  }
  return out.join(", ");
}
// Shared by the staff panel and customer links: which stays, period,
// payments and document type a request covers. Monthly agreements bill one
// period at a time; a group lists every space that has that period.
export function prepareDocument(
  d: Data,
  stays: Rental[],
  choice: Kind,
  selected?: number,
) {
  const r = stays[0];
  // A cancelled reservation has one document: its cancellation letter.
  const letter = r?.state === "cancelled";
  const periods = r ? billingPeriods(r) : [];
  const index =
    selected != null && selected < periods.length
      ? selected
      : Math.max(0, periods.length - 1);
  const period =
    r?.months?.length && choice !== "Confirmation" && !letter
      ? index
      : undefined;
  const ids = new Set(stays.map((s) => s.id));
  const transactions = d.payments.filter(
    (p) =>
      ids.has(p.rental) &&
      (period === undefined || (p.billing_month || 1) === period + 1),
  );
  const bills: Rental[] = stays.flatMap((s) => {
    if (period === undefined) return [s];
    const month = s.months?.[period];
    if (!month) return [];
    return [
      {
        ...s,
        price: month.amount,
        discounts: s.discounts?.filter((x) => x.month === period + 1),
        charges: s.charges?.filter((x) => x.month === period + 1),
        monthly_start: month.start,
        terms: month.due === month.start ? "advance" : "departure",
        arrival: month.start + "T12:00:00Z",
        checked_in: "",
        checked_out: "",
        departure_date: month.end,
      },
    ];
  });
  const source = period === undefined ? d : { ...d, payments: transactions };
  const group = stays.length > 1;
  // Receipts follow one stay's transactions; a group gets an invoice instead.
  const kind: Kind = letter
    ? "Cancellation"
    : stays.some((s) => s.price == null)
      ? choice === "Receipt" && transactions.length && !group
        ? "Receipt"
        : "Confirmation"
      : choice === "Receipt" && (!transactions.length || group)
        ? "Invoice"
        : choice === "Cancellation"
          ? "Confirmation"
          : choice;
  return { periods, index, period, transactions, bills, source, kind };
}
const date = (at: Date) =>
  at.toLocaleDateString("en-US", {
    timeZone: "America/New_York",
    month: "short",
    day: "numeric",
    year: "numeric",
  });

// A selected monthly installment is billed independently, even if another
// installment from the same stay is also on this invoice.
export function invoiceLines(d: Data, stays: Rental[]) {
  return stays.flatMap((stay) =>
    billingPeriods(stay).map((period, index) => {
      const prepared = prepareDocument(d, [stay], "Invoice", index);
      const bill = prepared.bills[0];
      const received = cents(prepared.transactions.map((p) => p.amount));
      const discount = discountTotal(bill),
        extras = chargeTotal(bill);
      return {
        key: stay.id + "-" + index,
        bill,
        period,
        index,
        received,
        discount,
        extras,
        due: cents([bill.price, extras, -discount, -received]),
        payments: prepared.transactions,
      };
    }),
  );
}
export type CombinedLine = ReturnType<typeof invoiceLines>[number];
export function invoiceTotals(lines: CombinedLine[]) {
  const add = (fn: (line: CombinedLine) => number) => cents(lines.map(fn));
  return {
    base: add((l) => l.bill.price),
    extras: add((l) => l.extras),
    discount: add((l) => l.discount),
    paid: add((l) => l.received),
    balance: add((l) => l.due),
  };
}
export function createCombinedInvoice(
  d: Data,
  payer: number,
  lines: CombinedLine[],
) {
  if (
    !lines.length ||
    new Set(lines.map((l) => l.key)).size !== lines.length ||
    lines.some(
      (l) =>
        l.bill.price == null ||
        l.bill.state === "cancelled" ||
        d.reportScope?.stays.includes(l.bill.id),
    )
  )
    throw Error("Review the selected stays.");
  const bills = lines.map((l) => l.bill);
  return createDocument(
    { ...d, payments: lines.flatMap((l) => l.payments) },
    bills[0],
    "Invoice",
    undefined,
    bills,
    { payer, lines },
  );
}
export async function createDocument(
  d: Data,
  r: Rental,
  kind: Kind,
  monthIndex?: number,
  group?: Rental[],
  combined?: { payer: number; lines: CombinedLine[] },
): Promise<CustomerDocument> {
  const { customer, vehicle, paid: stayPaid, balance: stayBalance } = ledger(d);
  const items = new Map(combined?.lines.map((l) => [l.bill, l] as const));
  const paid = (s: Rental) => items.get(s)?.received ?? stayPaid(s);
  const balance = (s: Rental) => items.get(s)?.due ?? stayBalance(s);
  const person = customer(combined?.payer ?? r.customer),
    truck = vehicle(r.vehicle);
  const many = !!group && (group.length > 1 || !!combined);
  const stays = many ? group : [r];
  const ids = new Set(stays.map((s) => s.id));
  const payments = d.payments
    .filter((p) => ids.has(p.rental))
    .sort((a, b) => a.id - b.id);
  // A group uses G and its first stay's number, e.g. INV-G000041.
  const serial = combined
    ? "C" + crypto.randomUUID().replaceAll("-", "").slice(0, 12).toUpperCase()
    : many
      ? "G" + String(r.group_id ?? r.id).padStart(6, "0")
      : String(r.id).padStart(6, "0");
  const reference = many ? "CNF-" + serial : confirmationNumber(r.id);
  const number =
    kind === "Confirmation" || kind === "Cancellation"
      ? reference
      : (kind === "Invoice" ? "INV-" : "RCT-") +
        serial +
        (monthIndex ? "-" + String(monthIndex + 1).padStart(2, "0") : "");
  const title = combined
    ? "Combined invoice"
    : kind === "Confirmation"
      ? many
        ? stays.every((s) => s.lease_type)
          ? "Group lease confirmation"
          : stays.some((s) => s.state === "reserved")
            ? "Group reservation confirmation"
            : "Group booking confirmation"
        : r.lease_type
          ? "Lease confirmation"
          : r.state === "reserved"
            ? "Reservation confirmation"
            : "Booking confirmation"
      : kind === "Cancellation"
        ? "Cancellation letter"
        : kind;
  const net = cents(stays.map(paid)),
    due = cents(stays.map(balance)),
    priced = stays.every((s) => s.price != null);
  const cancelled =
    kind === "Cancellation" && r.cancelled_at
      ? calendarDate(day(r.cancelled_at))
      : "";
  const status = cancelled
    ? "Cancelled"
    : !priced
      ? "Price pending"
      : due < 0
        ? "Credit"
        : due === 0
          ? net > 0
            ? "Paid in full"
            : "No balance"
          : net > 0
            ? "Partially paid"
            : "Unpaid";
  const summary = cancelled
    ? "Cancelled " +
      cancelled +
      (net > 0 ? " · " + money(net) + " on record" : " · Nothing due")
    : !priced
      ? "Price pending"
      : due < 0
        ? "Credit " + money(-due)
        : due === 0
          ? "Balance due $0.00"
          : "Balance due " + money(due);
  const issued = date(new Date());
  const pdf = await PDFDocument.create();
  pdf.setTitle("GT Parking | " + title + " " + number);
  pdf.setAuthor("GT Parking");
  const regular = await pdf.embedFont(StandardFonts.Helvetica),
    bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const image = await pdf.embedJpg(logo);
  const mark = new Image();
  mark.src = logo;
  await mark.decode();
  const pages: string[] = [];
  let page: PDFPage;
  const canvas = document.createElement("canvas");
  canvas.width = 1530;
  canvas.height = 1980;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(2.5, 2.5);
  function box(x: number, y: number, w: number, h: number, fill: string) {
    page.drawRectangle({
      x,
      y: 792 - y - h,
      width: w,
      height: h,
      color: color(fill),
    });
    ctx.fillStyle = fill;
    ctx.fillRect(x, y, w, h);
  }
  const extra: Promise<void>[] = [];
  function text(
    value: string,
    x: number,
    y: number,
    size = 11,
    strong = false,
    fill = ink,
    right = false,
    max = 530,
  ) {
    const font = strong ? bold : regular;
    const str = value.replace(/[\r\n\t]+/g, " ").trim();
    if (!str) return;
    // Preserve non-Latin names when Helvetica lacks a glyph.
    let width = 0,
      asImage = false;
    ctx.font = (strong ? "bold " : "") + size + "px Arial";
    try {
      width = font.widthOfTextAtSize(str, size);
    } catch {
      width = ctx.measureText(str).width;
      asImage = true;
    }
    const scale = Math.min(1, max / width);
    const left = right ? x - width * scale : x;
    ctx.fillStyle = fill;
    ctx.fillText(str, left, y, max);
    if (!asImage) {
      page.drawText(str, {
        x: left,
        y: 792 - y,
        size: size * scale,
        font,
        color: color(fill),
      });
    } else {
      const current = page;
      const tile = document.createElement("canvas");
      tile.width = Math.ceil(Math.min(width, max) * 4) + 4;
      tile.height = size * 6;
      const c = tile.getContext("2d")!;
      c.scale(4, 4);
      c.font = ctx.font;
      c.fillStyle = fill;
      c.fillText(str, 0, size, max);
      extra.push(
        pdf.embedPng(tile.toDataURL()).then((img) => {
          current.drawImage(img, {
            x: left,
            y: 792 - y - size / 2,
            width: tile.width / 4,
            height: tile.height / 4,
          });
        }),
      );
    }
  }
  // Splits text into at most `limit` lines that fit `max`; text() shrinks
  // whatever still overflows on the last line.
  function wrap(
    value: string,
    size: number,
    strong: boolean,
    max: number,
    limit = 2,
  ) {
    const font = strong ? bold : regular;
    const width = (str: string) => {
      try {
        return font.widthOfTextAtSize(str, size);
      } catch {
        ctx.font = (strong ? "bold " : "") + size + "px Arial";
        return ctx.measureText(str).width;
      }
    };
    const lines: string[] = [];
    let current = "";
    for (const word of value.replace(/\s+/g, " ").trim().split(" ")) {
      const next = current ? current + " " + word : word;
      if (current && lines.length < limit - 1 && width(next) > max) {
        lines.push(current);
        current = word;
      } else current = next;
    }
    if (current) lines.push(current);
    return lines;
  }
  function start() {
    page = pdf.addPage([612, 792]);
    box(0, 0, 612, 792, white);
    box(0, 0, 612, 6, ink);
    box(452, 0, 160, 6, teal);
    page.drawImage(image, { x: 36, y: 792 - 99, width: 144, height: 72 });
    ctx.drawImage(mark, 36, 27, 144, 72);
    text(
      title,
      572,
      58,
      kind === "Confirmation" ? 19 : 30,
      true,
      ink,
      true,
      368,
    );
    if (kind === "Invoice") {
      text("Invoice number", 352, 79, 10, false, muted);
      text(number, 572, 79, 11, true, ink, true);
      text(
        combined ? "Stays" : "Confirmation number",
        352,
        96,
        10,
        false,
        muted,
      );
      text(
        combined ? String(ids.size) : reference,
        572,
        96,
        11,
        true,
        teal,
        true,
      );
    } else {
      text(number, 572, 81, 12, true, teal, true);
    }
    text("GT Parking  /  Truck & Trailer Parking", 40, 113, 11, true);
    text(
      "3120D NW 16th Terrace, Pompano Beach, FL 33064",
      40,
      128,
      9,
      false,
      muted,
    );
    text(phone + "   ·   gttruckparking.com", 40, 142, 9, false, muted);
    text(officeEmail, 40, 156, 9, false, muted);
    text("Issued", 352, 118, 10, false, muted);
    text(issued, 572, 118, 10, true, ink, true);
    text(cancelled ? "Cancelled" : "Terms", 352, 134, 10, false, muted);
    text(
      cancelled
        ? cancelled
        : combined
          ? "See line items"
          : monthIndex === undefined && r.months?.length
            ? "Per invoice"
            : r.terms === "advance"
              ? "In advance"
              : r.lease_type
                ? "At term end"
                : "At departure",
      572,
      134,
      10,
      true,
      ink,
      true,
    );
    text("Status", 352, 150, 10, false, muted);
    text(
      status,
      572,
      150,
      10,
      true,
      due > 0 || cancelled ? "#935007" : teal,
      true,
    );
    box(40, 166, 532, 1, line);
  }
  function finish() {
    box(40, 727, 532, 1, line);
    text("Thank you for choosing GT Parking.", 40, 749, 11, true);
    text(
      "Questions? Call " + phone + " and reference " + number + ".",
      40,
      765,
      9,
      false,
      muted,
    );
    text("Page " + (pages.length + 1), 572, 765, 9, false, muted, true);
    pages.push(canvas.toDataURL("image/png"));
  }
  start();
  text(cancelled ? "TO" : "BILL TO", 40, 191, 9, true, teal);
  const { name, company } = combined
    ? { name: person.name, company: "" }
    : bookingNames(person, r);
  const both = !!(name && company);
  text(name || company, 40, both ? 207 : 212, 14, true, ink, false, 268);
  if (both) text(company, 40, 221, 11, true, teal, false, 268);
  const contactLines = [
    person.phone,
    person.email,
    person.billing_address,
  ].filter(Boolean);
  contactLines.forEach((line, i) =>
    text(
      line!,
      40,
      (both ? 233 : 227) + i * (both ? 11.5 : 13),
      line === person.billing_address ? 9 : 10,
      false,
      muted,
      false,
      268,
    ),
  );
  // One row per space, then combined payments and totals.
  function drawGroup() {
    const startOf = (s: Rental) =>
      monthIndex === undefined && s.monthly_start
        ? s.monthly_start
        : day(s.checked_in || s.arrival);
    const endOf = (s: Rental) =>
      s.checked_out && !s.lease_type ? day(s.checked_out) : outDate(s);
    text("PARKING DETAILS", 328, 191, 9, true, teal);
    text(
      (combined
        ? ids.size + (ids.size === 1 ? " stay" : " stays")
        : stays.length + " spaces") +
        (kind === "Invoice" ? "" : "   /   " + reference),
      328,
      212,
      14,
      true,
      ink,
      false,
      244,
    );
    text(
      "Spaces " + spaceRanges(stays.map((s) => s.space).filter(Boolean)),
      328,
      229,
      10,
      false,
      muted,
      false,
      244,
    );
    box(40, 262, 532, 57, pale);
    const starts = stays.map(startOf).sort(),
      ends = stays.map(endOf).filter(Boolean).sort();
    text("START DATE", 54, 282, 9, true, muted);
    text(calendarDate(starts[0]), 54, 302, 11, true);
    text("END DATE", 328, 282, 9, true, muted);
    text(calendarDate(ends[ends.length - 1] || ""), 328, 302, 11, true);
    let y = 333;
    function head() {
      box(40, y, 532, 29, ink);
      text("SPACE", 53, y + 19, 9, true, white);
      text("SERVICE AND VEHICLE", 118, y + 19, 9, true, white);
      text("CONFIRMATION", 388, y + 19, 9, true, white);
      text("AMOUNT", 559, y + 19, 9, true, white, true);
      y += 29;
    }
    head();
    for (const s of stays) {
      if (y > (combined ? 607 : 650)) {
        finish();
        start();
        y = 190;
        head();
      }
      const v = vehicle(s.vehicle);
      const service = s.lease_type
        ? "Fixed-term space lease"
        : s.rate_plan === "monthly"
          ? "Monthly truck parking"
          : "Truck & trailer parking";
      const rate =
        combined && s.months?.length
          ? "Billing period " + (items.get(s)!.index + 1)
          : monthIndex !== undefined
            ? "Billing period " + (monthIndex + 1)
            : s.billed_days && s.daily_rate
              ? s.billed_days +
                (s.billed_days === 1 ? " day" : " days") +
                " × " +
                money(s.daily_rate)
              : "";
      const truckText =
        [
          v?.plate && "Plate " + v.plate,
          v?.unit && "Unit " + v.unit,
          v?.trailer && "Trailer " + v.trailer,
        ]
          .filter(Boolean)
          .join(" · ") || "Vehicle to be assigned";
      text(s.space ? String(s.space) : "—", 53, y + 22, 14, true);
      text(service, 118, y + 15, 10, true, ink, false, 258);
      text(
        [rate, truckText].filter(Boolean).join("   ·   "),
        118,
        y + 28,
        9,
        false,
        muted,
        false,
        258,
      );
      text(confirmationNumber(s.id), 388, y + 22, 10, true, teal);
      text(
        s.price != null ? money(s.price) : "Pending",
        559,
        y + 22,
        11,
        true,
        ink,
        true,
      );
      const item = items.get(s);
      if (item) {
        text(
          calendarDate(item.period.start) +
            " - " +
            (item.period.end ? calendarDate(item.period.end) : "Open-ended") +
            "   /   " +
            (item.period.due
              ? "Due " + calendarDate(item.period.due)
              : "Due at departure"),
          118,
          y + 42,
          9,
          false,
          muted,
          false,
          434,
        );
        text(
          "Extras " +
            money(item.extras) +
            "    Discount " +
            money(item.discount) +
            "    Net paid " +
            money(item.received),
          118,
          y + 56,
          9,
          false,
          ink,
          false,
          300,
        );
        text(
          (item.due < 0 ? "Credit " : "Balance ") + money(Math.abs(item.due)),
          559,
          y + 56,
          10,
          true,
          teal,
          true,
          134,
        );
      }
      y += item ? 65 : 34;
      box(40, y, 532, 1, line);
    }
    // Extra services, each under its space and confirmation.
    for (const s of stays) {
      for (const c of activeCharges(s)) {
        const lines = wrap(c.description, 10, true, 258);
        const height = 21 + lines.length * 13;
        if (y + height > 684) {
          finish();
          start();
          y = 190;
          head();
        }
        text(s.space ? String(s.space) : "—", 53, y + 20, 11, false, muted);
        lines.forEach((value, i) =>
          text(value, 118, y + 15 + i * 13, 10, true, ink, false, 258),
        );
        text(
          (combined ? "Period " + (items.get(s)!.index + 1) + " · " : "") +
            "Extra charge · Added " +
            date(new Date(c.created)),
          118,
          y + 15 + lines.length * 13,
          9,
          false,
          muted,
          false,
          258,
        );
        text(confirmationNumber(s.id), 388, y + 20, 10, true, teal);
        text(money(c.amount), 559, y + 20, 11, true, ink, true);
        y += height;
        box(40, y, 532, 1, line);
      }
    }
    y += 24;
    function paymentHeading() {
      text("PAYMENT HISTORY", 40, y, 9, true, teal);
      y += 21;
    }
    if (y > 640) {
      finish();
      start();
      y = 195;
    }
    paymentHeading();
    if (!payments.length) {
      text("No payment recorded", 40, y, 10, false, muted);
      y += 20;
    }
    for (const p of payments) {
      if (y > 690) {
        finish();
        start();
        y = 195;
        paymentHeading();
      }
      const space = stays.find((s) => s.id === p.rental)?.space;
      text(time(p.created) + " ET", 40, y, 10, false, muted);
      text(space ? "Space " + space : "", 205, y, 10, false, ink);
      if (combined)
        text(
          confirmationNumber(p.rental) + " · Period " + (p.billing_month || 1),
          40,
          y + 12,
          8,
          false,
          muted,
        );
      text(
        p.method === "Square" ? "Card / Square" : p.method,
        268,
        y,
        10,
        true,
      );
      text(
        (p.is_advance
          ? "Parking advance"
          : p.kind.charAt(0).toUpperCase() + p.kind.slice(1)) +
          " #" +
          p.id,
        372,
        y,
        10,
      );
      text(money(p.amount), 572, y, 10, true, ink, true);
      y += combined ? 32 : 21;
    }
    const agreed = cents(stays.map((s) => s.price ?? 0)),
      extras = cents(stays.map((s) => chargeTotal(s))),
      discounted = cents(stays.map((s) => discountTotal(s)));
    // Keep the totals box above the footer rule at 727.
    const lines = priced
      ? 2 + (discounted ? 2 : 0) + (due === 0 ? 1 : 0)
      : payments.length
        ? 1
        : 0;
    if (y > 638 - lines * 20) {
      finish();
      start();
      y = 196;
    }
    y += 8;
    box(40, y, 532, 1, line);
    y += 24;
    text("PAYMENT INFORMATION", 40, y, 9, true, teal);
    // The earliest date any space in the group still owes money.
    const deadline = stays
      .filter((s) => balance(s) > 0)
      .map((s) =>
        monthIndex !== undefined
          ? s.months?.[monthIndex]?.due || startOf(s)
          : s.terms === "advance"
            ? startOf(s)
            : endOf(s),
      )
      .filter(Boolean)
      .sort()[0];
    text(
      !priced
        ? "Agreed price pending."
        : due <= 0
          ? "No payment due."
          : combined
            ? "See due dates on each line."
            : deadline
              ? "Payment due " + calendarDate(deadline)
              : "Payment due at departure.",
      40,
      y + 21,
      10,
      false,
      ink,
      false,
      260,
    );
    text(
      priced && due <= 0
        ? "Please retain this copy for your records."
        : "Cash, Zelle, wire transfer or credit card.",
      40,
      y + 37,
      10,
    );
    text("All amounts in US dollars.", 40, y + 54, 9, false, muted);
    function total(label: string, amount: string) {
      text(label, 324, y, 10, false, muted);
      text(amount, 560, y, 11, true, ink, true);
      y += 20;
    }
    if (priced) {
      total(
        kind === "Invoice" && !discounted
          ? "Invoice total"
          : extras
            ? "Total"
            : "Agreed total",
        money(cents([agreed, extras])),
      );
      if (discounted) {
        total("Discount", "-" + money(discounted));
        total("After discount", money(cents([agreed, extras, -discounted])));
      }
      total("Net payments", money(net));
      if (due === 0) total("Balance due", money(0));
    } else if (payments.length) total("Net advance", money(net));
    box(311, y - 3, 261, 48, priced && due <= 0 ? teal : ink);
    text(
      !priced
        ? "PRICE PENDING"
        : due < 0
          ? "CREDIT"
          : due === 0
            ? net > 0
              ? "PAID IN FULL"
              : "NO BALANCE"
            : "BALANCE DUE",
      324,
      y + 26,
      10,
      true,
      white,
    );
    text(
      priced ? money(due === 0 ? net : Math.abs(due)) : "—",
      558,
      y + 28,
      18,
      true,
      white,
      true,
      120,
    );
    finish();
  }
  async function save(): Promise<CustomerDocument> {
    await Promise.all(extra);
    const file = new File(
      [new Uint8Array(await pdf.save())],
      "GT-Parking-" +
        (kind === "Cancellation" ? "cancellation-" : "") +
        number +
        ".pdf",
      { type: "application/pdf" },
    );
    return { file, pages, title, number, phone, officeEmail, summary };
  }
  if (many) {
    drawGroup();
    return save();
  }
  text("PARKING DETAILS", 328, 191, 9, true, teal);
  text(
    (r.space ? "Space " + r.space : "Unassigned") +
      (kind === "Invoice" ? "" : "   /   " + confirmationNumber(r.id)),
    328,
    212,
    14,
    true,
    ink,
    false,
    244,
  );
  text(
    [
      truck?.plate && "Plate " + truck.plate,
      truck?.unit && "Unit " + truck.unit,
    ]
      .filter(Boolean)
      .join("   ·   "),
    328,
    229,
    10,
    false,
    muted,
    false,
    244,
  );
  if (truck?.trailer)
    text("Trailer " + truck.trailer, 328, 244, 10, false, muted, false, 244);
  box(40, 262, 532, 57, pale);
  const startDay =
    monthIndex === undefined && r.monthly_start
      ? r.monthly_start
      : day(r.checked_in || r.arrival);
  const endDay =
    r.checked_out && !r.lease_type ? day(r.checked_out) : outDate(r);
  text(cancelled ? "PLANNED ARRIVAL" : "START DATE", 54, 282, 9, true, muted);
  text(calendarDate(startDay), 54, 302, 11, true);
  text(cancelled ? "PLANNED DEPARTURE" : "END DATE", 328, 282, 9, true, muted);
  text(calendarDate(endDay), 328, 302, 11, true);
  // The staff reason for cancelling is internal and never appears here.
  function drawLetter() {
    let y = 356;
    function paragraph(value: string) {
      for (const row of wrap(value, 11, false, 532, 6)) {
        text(row, 40, y, 11, false, ink, false, 532);
        y += 17;
      }
      y += 10;
    }
    paragraph("Dear " + (name || company || "customer") + ",");
    paragraph(
      "This letter confirms that your parking reservation " +
        number +
        " at GT Parking was cancelled on " +
        cancelled +
        ". The space is no longer held for you, and you do not need to do anything else to cancel it.",
    );
    const refunded = cents(
      payments.filter((p) => p.kind === "refund").map((p) => -p.amount),
    );
    paragraph(
      !payments.length
        ? "We have no payment on record for this reservation, and nothing is due."
        : (refunded > 0
            ? "Refunds of " +
              money(refunded) +
              " are recorded for this reservation. "
            : "") +
            (net > 0
              ? "We have " +
                money(net) +
                (refunded > 0 ? " remaining" : "") +
                " on record from your payments. Please contact our office about this amount. Nothing further is due."
              : "No payment remains on record, and nothing is due."),
    );
    paragraph(
      "If you did not ask for this cancellation, or you would like to book again, call " +
        phone +
        " or email " +
        officeEmail +
        ".",
    );
    y += 6;
    text("Sincerely,", 40, y, 11);
    text("GT Parking", 40, y + 20, 12, true);
    y += 56;
    if (!payments.length) return finish();
    const heading = () => {
      text("PAYMENT HISTORY", 40, y, 9, true, teal);
      y += 21;
    };
    heading();
    for (const p of payments) {
      if (y > 690) {
        finish();
        start();
        y = 195;
        heading();
      }
      text(time(p.created) + " ET", 40, y, 10, false, muted);
      text(
        p.method === "Square" ? "Card / Square" : p.method,
        228,
        y,
        10,
        true,
      );
      text(
        (p.is_advance
          ? "Parking advance"
          : p.kind.charAt(0).toUpperCase() + p.kind.slice(1)) +
          " #" +
          p.id,
        355,
        y,
        10,
      );
      text(money(p.amount), 572, y, 10, true, ink, true);
      y += 21;
    }
    finish();
  }
  if (cancelled) {
    drawLetter();
    return save();
  }
  box(40, 337, 532, 29, ink);
  text("SERVICE", 53, 356, 9, true, white);
  text("QTY", 350, 356, 9, true, white, true);
  text("RATE", 448, 356, 9, true, white, true);
  text("AMOUNT", 559, 356, 9, true, white, true);
  const monthly = r.rate_plan === "monthly";
  text(
    r.lease_type
      ? "Fixed-term space lease"
      : monthly
        ? "Monthly truck parking"
        : "Truck & trailer parking",
    53,
    389,
    11,
    true,
  );
  text(
    monthIndex !== undefined
      ? "Billing period " + (monthIndex + 1) + " of " + r.months!.length
      : monthly
        ? "Negotiated monthly rate"
        : r.rate_plan === "credit"
          ? "Credit card daily rate"
          : r.rate_plan === "standard"
            ? "Daily parking rate"
            : r.lease_type
              ? "Agreed full-term amount"
              : "Parking charge",
    53,
    405,
    9,
    false,
    muted,
  );
  text(
    r.billed_days
      ? String(r.billed_days) + (r.billed_days === 1 ? " day" : " days")
      : monthly
        ? monthIndex === undefined && r.months?.length
          ? r.months.length + " periods"
          : "1 month"
        : "1 stay",
    350,
    390,
    10,
    false,
    ink,
    true,
  );
  text(
    priced ? money(r.daily_rate || r.price) : "Pending",
    448,
    390,
    10,
    false,
    ink,
    true,
  );
  text(priced ? money(r.price) : "Pending", 559, 390, 11, true, ink, true);
  box(40, 419, 532, 1, line);
  let y = 419;
  // Extra services the customer asked for, each with what it is for.
  for (const c of activeCharges(r)) {
    const lines = wrap(c.description, 10, true, 280);
    const height = 23 + lines.length * 13;
    if (y + height > 700) {
      finish();
      start();
      y = 190;
      box(40, y, 532, 29, ink);
      text("SERVICE", 53, y + 19, 9, true, white);
      text("QTY", 350, y + 19, 9, true, white, true);
      text("RATE", 448, y + 19, 9, true, white, true);
      text("AMOUNT", 559, y + 19, 9, true, white, true);
      y += 29;
    }
    lines.forEach((value, i) =>
      text(value, 53, y + 17 + i * 13, 10, true, ink, false, 280),
    );
    text(
      "Extra charge · Added " + date(new Date(c.created)),
      53,
      y + 17 + lines.length * 13,
      9,
      false,
      muted,
      false,
      280,
    );
    text("1", 350, y + 18, 10, false, ink, true);
    text(money(c.amount), 448, y + 18, 10, false, ink, true);
    text(money(c.amount), 559, y + 18, 11, true, ink, true);
    y += height;
    box(40, y, 532, 1, line);
  }
  y += 26;
  if (kind === "Confirmation" && r.daily_rate) {
    text(
      "One-day minimum. Any eligible credit card fee is confirmed at payment.",
      40,
      y,
      9,
      false,
      muted,
    );
    y += 24;
  }
  function paymentHeading() {
    text("PAYMENT HISTORY", 40, y, 9, true, teal);
    y += 21;
  }
  paymentHeading();
  if (!payments.length) {
    text("No payment recorded", 40, y, 10, false, muted);
    y += 20;
  }
  for (const p of payments) {
    if (y > 690) {
      finish();
      start();
      y = 195;
      paymentHeading();
    }
    text(time(p.created) + " ET", 40, y, 10, false, muted);
    text(p.method === "Square" ? "Card / Square" : p.method, 228, y, 10, true);
    text(
      (p.is_advance
        ? "Parking advance"
        : p.kind.charAt(0).toUpperCase() + p.kind.slice(1)) +
        " #" +
        p.id,
      355,
      y,
      10,
    );
    text(money(p.amount), 572, y, 10, true, ink, true);
    y += 21;
  }
  const extras = chargeTotal(r),
    off = discountTotal(r);
  // Keep the totals box above the footer rule at 727.
  const lines = priced
    ? 2 + (off ? 2 : 0) + (due === 0 ? 1 : 0)
    : payments.length
      ? 1
      : 0;
  if (y > 638 - lines * 20) {
    finish();
    start();
    y = 196;
  }
  y += 8;
  box(40, y, 532, 1, line);
  y += 24;
  text("PAYMENT INFORMATION", 40, y, 9, true, teal);
  const deadline =
    monthIndex === undefined && r.months?.length
      ? r.months.find(
          (month, index) =>
            Math.round(
              (month.amount + chargeTotal(r, index) - discountTotal(r, index)) *
                100,
            ) >
            payments
              .filter((p) => (p.billing_month || 1) === index + 1)
              .reduce((total, p) => total + Math.round(p.amount * 100), 0),
        )?.due
      : monthIndex !== undefined
        ? r.months![monthIndex].due
        : r.terms === "advance"
          ? startDay
          : endDay;
  text(
    !priced
      ? "Agreed price pending."
      : priced && due <= 0
        ? "No payment due."
        : deadline
          ? "Payment due " + calendarDate(deadline)
          : "Payment due at departure.",
    40,
    y + 21,
    10,
    false,
    ink,
    false,
    260,
  );
  text(
    priced && due <= 0
      ? "Please retain this copy for your records."
      : "Cash, Zelle, wire transfer or credit card.",
    40,
    y + 37,
    10,
  );
  text("All amounts in US dollars.", 40, y + 54, 9, false, muted);
  function total(label: string, amount: string) {
    text(label, 324, y, 10, false, muted);
    text(amount, 560, y, 11, true, ink, true);
    y += 20;
  }
  if (priced) {
    total(
      kind === "Invoice" && !off
        ? "Invoice total"
        : extras
          ? "Total"
          : "Agreed total",
      money(cents([r.price, extras])),
    );
    if (off) {
      total("Discount", "-" + money(off));
      total("After discount", money(cents([r.price, extras, -off])));
    }
    total("Net payments", money(net));
    if (due === 0) total("Balance due", money(0));
  } else if (payments.length) total("Net advance", money(net));
  box(311, y - 3, 261, 48, priced && due <= 0 ? teal : ink);
  text(
    !priced
      ? "PRICE PENDING"
      : due < 0
        ? "CREDIT"
        : due === 0
          ? net > 0
            ? "PAID IN FULL"
            : "NO BALANCE"
          : "BALANCE DUE",
    324,
    y + 26,
    10,
    true,
    white,
  );
  text(
    priced ? money(due === 0 ? net : Math.abs(due)) : "—",
    558,
    y + 28,
    18,
    true,
    white,
    true,
    120,
  );
  finish();
  return save();
}
