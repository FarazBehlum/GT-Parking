import { discountTotal } from "./model";
import { useState, useEffect } from "react";
import {
  Download,
  Mail,
  Printer,
  Share2,
  MessageSquare,
  Copy,
  Send,
} from "lucide-react";
import {
  billingPeriods,
  invoiceNumber,
  bookingNames,
  ledger,
  calendarDate,
  confirmationNumber,
  day,
  outDate,
  money,
  zone,
  type Data,
  type Rental,
} from "./model";
import type { CustomerDocument, Kind } from "./invoice";
import {
  directEmail,
  download,
  emailDraft,
  printDocument,
  sendEmail,
  smsNumber,
} from "./delivery";

function TextDraft({
  doc,
  stay,
  paid,
  phone,
  setPhone,
}: {
  doc: CustomerDocument;
  stay: Rental;
  paid: number;
  phone: string;
  setPhone: (v: string) => void;
}) {
  const start = stay.monthly_start || day(stay.checked_in || stay.arrival);
  const end =
    stay.checked_out && !stay.lease_type
      ? day(stay.checked_out)
      : outDate(stay);
  const [body, edit] = useState(
    [
      "GT Parking - " + doc.title + " " + doc.number,
      (stay.space ? "Space " + stay.space + " | " : "") +
        calendarDate(start) +
        (end === start ? "" : end ? " - " + calendarDate(end) : " · Open stay"),
      stay.price != null
        ? "Total " +
          money(stay.price - discountTotal(stay)) +
          (discountTotal(stay)
            ? " after " + money(discountTotal(stay)) + " discount"
            : "") +
          " | Paid " +
          money(paid)
        : paid
          ? "Net advance " + money(paid)
          : "",
      doc.summary,
      "Questions? " + doc.phone + " or " + doc.officeEmail,
    ]
      .filter(Boolean)
      .join("\n"),
  );
  const [notice, notify] = useState("");
  const recipient = smsNumber(phone);
  const apple =
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const href =
    recipient && body.trim()
      ? "sms:" +
        recipient +
        (apple ? "&" : "?") +
        "body=" +
        encodeURIComponent(body.trim())
      : undefined;
  return (
    <div className="textDraft">
      <label>
        Customer phone
        <input
          type="tel"
          autoComplete="off"
          value={phone}
          placeholder="(954) 555-0123"
          onChange={(e) => setPhone(e.target.value)}
          aria-invalid={!!phone && !recipient}
        />
      </label>
      {phone && !recipient && (
        <small role="alert">
          Enter one US number with area code, or use + and the country code.
        </small>
      )}
      <label>
        Message
        <textarea
          rows={6}
          value={body}
          onChange={(e) => {
            edit(e.target.value);
            notify("");
          }}
        />
      </label>
      <a className="primary" href={href} aria-disabled={!href}>
        <MessageSquare size={17} />
        Open Messages
      </a>
      <button
        disabled={!body.trim()}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(body.trim());
            notify("Message copied.");
          } catch {
            notify("Select the message above and copy it manually.");
          }
        }}
      >
        <Copy size={16} />
        Copy message
      </button>
      <small role="status">{notice}</small>
      <small>
        Review the number and text before sending. If Messages opens blank,
        paste the copied text. To send the file, choose Share PDF and select
        Messages.
      </small>
    </div>
  );
}

export function Documents({
  d,
  customerId,
  initial,
  initialMonth,
  back,
}: {
  d: Data;
  customerId: number;
  initial?: Rental;
  initialMonth?: number;
  back: () => void;
}) {
  const stays = d.rentals.filter(
    (a) => a.customer === customerId && a.state !== "cancelled",
  );
  const [id, setId] = useState(initial?.id ?? stays[0]?.id);
  const r = stays.find((a) => a.id === id);
  const person = ledger(d).customer(customerId);
  const [to, setTo] = useState(person.email || "");
  const [phone, setPhone] = useState(person.phone || "");
  const [texting, setTexting] = useState(false);
  const [choice, choose] = useState<Kind>("Invoice");
  const [selected, setSelected] = useState<number | undefined>(initialMonth);
  const periods = r ? billingPeriods(r) : [];
  const index =
    selected != null && selected < periods.length
      ? selected
      : Math.max(0, periods.length - 1);
  const separated = !!r?.months?.length && choice !== "Confirmation";
  const period = separated ? periods[index] : undefined;
  const transactions = d.payments.filter(
    (p) => p.rental === id && (!period || (p.billing_month || 1) === index + 1),
  );
  const bill =
    period && r
      ? {
          ...r,
          price: period.amount,
          discounts: r.discounts?.filter((x) => x.month === index + 1),
          monthly_start: period.start,
          terms: period.due === period.start ? "advance" : "departure",
          arrival: period.start + "T12:00:00Z",
          checked_in: "",
          checked_out: "",
          departure_date: period.end,
        }
      : r;
  const source = period ? { ...d, payments: transactions } : d;
  const kind =
    r?.price == null
      ? choice === "Receipt" && transactions.length
        ? "Receipt"
        : "Confirmation"
      : choice === "Receipt" && !transactions.length
        ? "Invoice"
        : choice;
  const [ready, setReady] = useState<{ key: string; doc: CustomerDocument }>();
  const [message, say] = useState("");
  const [error, fail] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState("");
  const [notice, setNotice] = useState("");
  const key = JSON.stringify([
    r,
    index,
    transactions,
    person,
    d.vehicles.find((v) => v.id === r?.vehicle),
    kind,
  ]);
  const doc = ready?.key === key ? ready.doc : undefined;
  useEffect(() => {
    let active = true;
    fail("");
    say("");
    setNotice("");
    if (bill)
      import("./invoice")
        .then((m) =>
          m.createDocument(source, bill, kind, period ? index : undefined),
        )
        .then((result) => {
          if (active) setReady({ key, doc: result });
        })
        .catch(() => {
          if (active)
            fail("Unable to prepare this PDF. Reopen the stay and try again.");
        });
    return () => {
      active = false;
    };
  }, [key]);
  async function act(action: "print" | "draft" | "share" | "send") {
    if (!doc || !r) return;
    say("");
    fail("");
    setNotice("");
    try {
      if (action === "send") {
        const recipient = to.trim();
        setSending(true);
        const result = await sendEmail(recipient, doc, r.id, kind).finally(() =>
          setSending(false),
        );
        setSent(key + recipient);
        setNotice(
          "Sent " +
            doc.title.toLowerCase() +
            " " +
            doc.number +
            " to " +
            recipient +
            " at " +
            new Date(result.at).toLocaleTimeString("en-US", {
              hour: "numeric",
              minute: "2-digit",
              timeZone: zone,
            }) +
            "." +
            (result.delivered
              ? ""
              : " Demo mode: nothing was delivered. The send is listed in Team activity."),
        );
      }
      if (action === "print") await printDocument(doc);
      if (action === "draft") {
        download(await emailDraft(to.trim(), doc));
        say(
          "Open the downloaded .eml in a compatible mail app, review the recipient and attachment, then send. If it opens read-only, attach the downloaded PDF to a new email.",
        );
      }
      if (action === "share") {
        if (!navigator.share || !navigator.canShare?.({ files: [doc.file] })) {
          download(doc.file);
          say(
            "File sharing is unavailable here. Attach the downloaded PDF in your messaging app.",
          );
        } else
          await navigator.share({
            files: [doc.file],
            title: "GT Parking " + doc.number,
          });
      }
    } catch (e) {
      if (e instanceof Error && e.name === "AbortError") return;
      fail(
        action === "share"
          ? "Sharing failed. Download the PDF and attach it manually."
          : e instanceof Error
            ? e.message
            : "Could not prepare the document.",
      );
    }
  }
  return (
    <div className="documents">
      <div className="docTools">
        <button onClick={back}>
          ‹ Back to {initial ? "stay" : "customer"}
        </button>
        <h3>{r ? bookingNames(person, r).label : person.name}</h3>
        {r ? (
          <>
            <label>
              Parking stay
              <select
                value={id}
                onChange={(e) => {
                  setId(Number(e.target.value));
                  setSelected(undefined);
                  choose("Invoice");
                }}
              >
                {stays.map((stay) => (
                  <option value={stay.id} key={stay.id}>
                    {confirmationNumber(stay.id)} · Space {stay.space} ·{" "}
                    {calendarDate(day(stay.checked_in || stay.arrival))}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Document
              <select
                aria-label="Document"
                value={kind}
                onChange={(e) => choose(e.target.value as Kind)}
              >
                {r.price != null && <option>Invoice</option>}
                {transactions.length > 0 && (
                  <option value="Receipt">Receipt</option>
                )}
                <option>Confirmation</option>
              </select>
            </label>
            {separated && (
              <label>
                Billing period
                <select
                  value={index}
                  onChange={(e) => {
                    setSelected(+e.target.value);
                    choose("Invoice");
                  }}
                >
                  {periods.map((p, i) => (
                    <option key={i} value={i}>
                      {invoiceNumber(r.id, i)} · {calendarDate(p.start)} –{" "}
                      {calendarDate(p.end)}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {r.price == null && <p>Set an agreed price to issue an invoice.</p>}
            <div
              className="deliveryOptions"
              role="group"
              aria-label="Delivery method"
            >
              <button
                aria-pressed={!texting}
                onClick={() => {
                  setTexting(false);
                  say("");
                  if (doc) fail("");
                }}
              >
                <Mail size={16} />
                Email
              </button>
              <button
                aria-pressed={texting}
                onClick={() => {
                  setTexting(true);
                  say("");
                  if (doc) fail("");
                }}
              >
                <MessageSquare size={16} />
                Text
              </button>
            </div>
            {texting ? (
              doc && (
                <TextDraft
                  key={key}
                  doc={doc}
                  stay={bill!}
                  paid={ledger(source).paid(r)}
                  phone={phone}
                  setPhone={setPhone}
                />
              )
            ) : (
              <>
                <label>
                  Send to
                  <input
                    type="email"
                    autoComplete="off"
                    placeholder="Customer email"
                    value={to}
                    onChange={(e) => {
                      setTo(e.target.value);
                      say("");
                      fail("");
                      setNotice("");
                    }}
                  />
                </label>
                {directEmail && (
                  <button
                    className="primary"
                    disabled={!doc || !to.trim() || sending}
                    onClick={() => act("send")}
                  >
                    <Send size={17} />
                    {sending
                      ? "Sending…"
                      : sent === key + to.trim()
                        ? "Send again"
                        : "Send " + kind.toLowerCase()}
                  </button>
                )}
                {directEmail && (
                  <p role="status" className="sentNotice">
                    {notice && <span>{notice}</span>}
                  </p>
                )}
                <button
                  className={directEmail ? "draftButton" : "primary"}
                  disabled={!doc || !to.trim()}
                  onClick={() => act("draft")}
                >
                  <Mail size={17} />
                  Create email draft
                </button>
                <small>
                  {directEmail
                    ? "Send emails the PDF in one step. In this demo nothing is delivered. Create email draft downloads a copy to review in your mail app."
                    : "Downloads an email with the PDF attached for review before sending."}
                </small>
              </>
            )}
            <button disabled={!doc} onClick={() => act("share")}>
              <Share2 size={17} />
              Share PDF
            </button>
            <button disabled={!doc} onClick={() => doc && download(doc.file)}>
              <Download size={17} />
              Download PDF
            </button>
            <button disabled={!doc} onClick={() => act("print")}>
              <Printer size={17} />
              Print
            </button>
            <p role="status">
              {message || (doc ? doc.summary : !error ? "Preparing PDF…" : "")}
            </p>
          </>
        ) : (
          <p>No eligible stay selected.</p>
        )}
        {error && <p role="alert">{error}</p>}
      </div>
      <div className="docPreview">
        {r &&
          doc?.pages.map((src, i) => (
            <img
              src={src}
              alt={doc.title + " " + doc.number + " page " + (i + 1)}
              key={i}
            />
          ))}
      </div>
    </div>
  );
}
