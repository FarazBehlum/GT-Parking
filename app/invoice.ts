import { discountTotal } from "./model";
import { PDFDocument, StandardFonts, rgb, type PDFPage } from "pdf-lib";
import { logo } from "./brand";
import {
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

export type Kind = "Invoice" | "Receipt" | "Confirmation";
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
const date = (at: Date) =>
  at.toLocaleDateString("en-US", {
    timeZone: "America/New_York",
    month: "short",
    day: "numeric",
    year: "numeric",
  });

export async function createDocument(
  d: Data,
  r: Rental,
  kind: Kind,
  monthIndex?: number,
): Promise<CustomerDocument> {
  const { customer, vehicle, paid, balance } = ledger(d);
  const person = customer(r.customer),
    truck = vehicle(r.vehicle);
  const payments = d.payments
    .filter((p) => p.rental === r.id)
    .sort((a, b) => a.id - b.id);
  const number =
    kind === "Confirmation"
      ? confirmationNumber(r.id)
      : (kind === "Invoice" ? "INV-" : "RCT-") +
        String(r.id).padStart(6, "0") +
        (monthIndex ? "-" + String(monthIndex + 1).padStart(2, "0") : "");
  const title =
    kind === "Confirmation"
      ? r.lease_type
        ? "Lease confirmation"
        : r.state === "reserved"
          ? "Reservation confirmation"
          : "Booking confirmation"
      : kind;
  const net = paid(r),
    due = balance(r),
    priced = r.price != null;
  const status = !priced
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
  const summary = !priced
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
      text("Confirmation number", 352, 96, 10, false, muted);
      text(confirmationNumber(r.id), 572, 96, 11, true, teal, true);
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
    text("Terms", 352, 134, 10, false, muted);
    text(
      monthIndex === undefined && r.months?.length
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
    text(status, 572, 150, 10, true, due > 0 ? "#935007" : teal, true);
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
  text("BILL TO", 40, 191, 9, true, teal);
  const { name, company } = bookingNames(person, r);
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
  text("START DATE", 54, 282, 9, true, muted);
  text(calendarDate(startDay), 54, 302, 11, true);
  text("END DATE", 328, 282, 9, true, muted);
  text(calendarDate(endDay), 328, 302, 11, true);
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
            ? "Cash or Zelle daily rate"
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
  let y = 445;
  if (kind === "Confirmation" && r.daily_rate) {
    text(
      "Daily rates · One-day minimum. Cash or Zelle $30.00   /   Credit card $31.00",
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
  if (y > (discountTotal(r) ? 505 : 550)) {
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
            Math.round((month.amount - discountTotal(r, index)) * 100) >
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
      : "Cash, Zelle or credit card at the office.",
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
      kind === "Invoice" && !discountTotal(r)
        ? "Invoice total"
        : "Agreed total",
      money(r.price),
    );
    if (discountTotal(r)) {
      total("Discount", "-" + money(discountTotal(r)));
      total("After discount", money(r.price - discountTotal(r)));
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
  await Promise.all(extra);
  const file = new File(
    [new Uint8Array(await pdf.save())],
    "GT-Parking-" + number + ".pdf",
    { type: "application/pdf" },
  );
  return { file, pages, title, number, phone, officeEmail, summary };
}
