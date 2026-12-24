import { plans, type Plan } from "../options";

// The office phone and reply address from D-008 and D-018.
export const office = {
  phone: "(864) 524-8244",
  dial: "+18645248244",
  email: "gt.businessgroupfl@gmail.com",
};

export type QueuedEmail = {
  id: number;
  rental: number;
  recipient: string;
  name: string;
  plate: string;
  plan: Plan;
  arrival: string;
  departure: string;
  cents: number;
};

const escape = (text: string) =>
  text.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
const longDate = (day: string) =>
  new Date(day + "T12:00:00Z").toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
const money = (cents: number) =>
  "$" +
  (cents / 100).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

export const reference = (rental: number) =>
  "CNF-" + String(rental).padStart(6, "0");

export function confirmationEmail(m: QueuedEmail) {
  const number = reference(m.rental);
  const first = m.name.trim().split(/\s+/)[0] || "there";
  const rows: [string, string][] = [
    ["Confirmation number", number],
    ["Plan", plans[m.plan] ?? m.plan],
    ["Arrival", longDate(m.arrival)],
    ["Departure", longDate(m.departure)],
    ["Vehicle plate", m.plate],
    ["Paid", money(m.cents) + " through Square"],
  ];
  const subject = "Your GT Truck Parking reservation " + number;
  const text = [
    "Hi " + first + ",",
    "",
    "Your parking is booked and paid. Show your confirmation number at the office when you arrive.",
    "",
    ...rows.map(([label, value]) => label + ": " + value),
    "",
    m.plan === "monthly"
      ? "Your payment covers the first month. The office will contact you about renewing."
      : "",
    "Questions or changes? Call " + office.phone + " or reply to this email.",
    "",
    "GT Truck Parking",
  ]
    .filter((line, i, all) => line !== "" || all[i - 1] !== "")
    .join("\n");
  const html = `<!DOCTYPE html><html><body style="margin:0;padding:24px;background:#eff5f8;font-family:Arial,Helvetica,sans-serif;color:#102e4b">
<table role="presentation" width="100%" style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #d4e0e7;border-radius:8px;border-collapse:separate">
<tr><td style="padding:24px 24px 8px"><p style="margin:0;font-size:14px;color:#00766f;font-weight:bold">GT Truck Parking</p>
<h1 style="margin:8px 0 0;font-size:22px">Your parking is booked</h1></td></tr>
<tr><td style="padding:8px 24px;font-size:16px;line-height:1.5">Hi ${escape(first)}, your reservation is paid. Show your confirmation number at the office when you arrive.</td></tr>
<tr><td style="padding:8px 24px"><table role="presentation" width="100%" style="border-collapse:collapse;font-size:15px">
${rows
  .map(
    ([label, value], i) =>
      `<tr><td style="padding:8px 0;color:#4a6277;border-top:1px solid #d4e0e7">${escape(label)}</td><td style="padding:8px 0;text-align:right;border-top:1px solid #d4e0e7;${i === 0 ? "font-size:18px;font-weight:bold" : ""}">${escape(value)}</td></tr>`,
  )
  .join("\n")}
</table></td></tr>
${m.plan === "monthly" ? '<tr><td style="padding:8px 24px;font-size:15px;line-height:1.5">Your payment covers the first month. The office will contact you about renewing.</td></tr>' : ""}
<tr><td style="padding:8px 24px 24px;font-size:15px;line-height:1.5">Questions or changes? Call <a href="tel:${office.dial}" style="color:#00766f">${office.phone}</a> or reply to this email.</td></tr>
</table></body></html>`;
  return { subject, text, html };
}

export type BookingAlert = Pick<
  QueuedEmail,
  "rental" | "plan" | "arrival" | "departure" | "cents"
> & { space: number };

// For the owner. Names no customer: the staff app has those details.
export function alertEmail(a: BookingAlert) {
  const number = reference(a.rental);
  return {
    subject:
      "New online booking " + number + ", arriving " + longDate(a.arrival),
    text: [
      "A customer booked and paid online.",
      "",
      "Confirmation number: " + number,
      "Space: " + a.space,
      "Plan: " + (plans[a.plan] ?? a.plan),
      "Arrival: " + longDate(a.arrival),
      "Departure: " + longDate(a.departure),
      "Paid: " + money(a.cents),
      "",
      "For the driver and truck, open Front desk, then Activity, in the staff app.",
    ].join("\n"),
  };
}
