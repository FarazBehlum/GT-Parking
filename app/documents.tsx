import { chargeTotal, discountTotal } from "./model";
import { useState, useEffect } from "react";
import {
  Download,
  Mail,
  Printer,
  Share2,
  MessageSquare,
  Copy,
  Send,
  Link2,
  Image as ImageIcon,
  FileImage,
} from "lucide-react";
import {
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
import {
  createDocument,
  kindName,
  prepareDocument,
  spaceRanges,
  type CustomerDocument,
  type Kind,
} from "./invoice";
import {
  copyImage,
  directEmail,
  documentImage,
  download,
  imageFile,
  emailDraft,
  printDocument,
  sendEmail,
  smsLink,
  smsNumber,
} from "./delivery";
import { DocumentLinks } from "./document-links";

function TextDraft({
  doc,
  stays,
  paid,
  phone,
  setPhone,
}: {
  doc: CustomerDocument;
  stays: Rental[];
  paid: number;
  phone: string;
  setPhone: (v: string) => void;
}) {
  const stay = stays[0];
  const startOf = (s: Rental) =>
    s.monthly_start || day(s.checked_in || s.arrival);
  const endOf = (s: Rental) =>
    s.checked_out && !s.lease_type ? day(s.checked_out) : outDate(s);
  const many = stays.length > 1;
  const start = stays.map(startOf).sort()[0];
  const end = many
    ? stays.map(endOf).filter(Boolean).sort().at(-1) || ""
    : endOf(stay);
  const discounts = stays.reduce((s, x) => s + discountTotal(x), 0);
  const extras = stays.reduce((s, x) => s + chargeTotal(x), 0);
  const agreed =
    stays.reduce((s, x) => s + (x.price ?? 0), 0) + extras - discounts;
  const [body, edit] = useState(
    [
      "GT Parking - " + doc.title + " " + doc.number,
      (many
        ? "Spaces " + spaceRanges(stays.map((s) => s.space)) + " | "
        : stay.space
          ? "Space " + stay.space + " | "
          : "") +
        calendarDate(start) +
        (end === start ? "" : end ? " - " + calendarDate(end) : " · Open stay"),
      stay.state === "cancelled"
        ? ""
        : stays.every((s) => s.price != null)
          ? "Total " +
            money(agreed) +
            (extras ? " including " + money(extras) + " extra charges" : "") +
            (discounts ? " after " + money(discounts) + " discount" : "") +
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
  const href = smsLink(phone, body);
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
  grouped,
  setGrouped,
  back,
}: {
  d: Data;
  customerId: number;
  initial?: Rental;
  initialMonth?: number;
  grouped: boolean;
  setGrouped: (whole: boolean) => void;
  back: () => void;
}) {
  const stays = d.rentals.filter(
    (a) =>
      a.customer === customerId &&
      (a.state !== "cancelled" || !!a.cancelled_at),
  );
  const [id, setId] = useState(
    initial?.id ?? (stays.find((a) => a.state !== "cancelled") ?? stays[0])?.id,
  );
  const r = stays.find((a) => a.id === id);
  const letter = r?.state === "cancelled";
  const person = ledger(d).customer(customerId);
  const [to, setTo] = useState(person.email || "");
  const [phone, setPhone] = useState(person.phone || "");
  const [mode, setMode] = useState<"email" | "text" | "link">("email");
  const texting = mode === "text";
  const [choice, choose] = useState<Kind>("Invoice");
  const [selected, setSelected] = useState<number | undefined>(initialMonth);
  // Spaces booked together can share one invoice, confirmation or link.
  const group =
    r?.group_id && !letter
      ? d.rentals
          .filter((x) => x.group_id === r.group_id && x.state !== "cancelled")
          .sort((a, b) => a.space - b.space || a.id - b.id)
      : [];
  const wholeGroup = grouped && group.length > 1;
  const covered = r ? (wholeGroup ? group : [r]) : [];
  const { periods, index, period, transactions, bills, source, kind } =
    prepareDocument(d, covered, choice, selected);
  const separated = period !== undefined;
  const bill = bills[0];
  const groupNumber = (i: number) =>
    "INV-G" +
    String(r?.group_id).padStart(6, "0") +
    (i ? "-" + String(i + 1).padStart(2, "0") : "");
  const [ready, setReady] = useState<{ key: string; doc: CustomerDocument }>();
  const [message, say] = useState("");
  const [error, fail] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState("");
  const [notice, setNotice] = useState("");
  const key = JSON.stringify([
    bills,
    index,
    transactions,
    person,
    covered.map((s) => d.vehicles.find((v) => v.id === s.vehicle)),
    kind,
    wholeGroup,
  ]);
  const doc = ready?.key === key ? ready.doc : undefined;
  useEffect(() => {
    let active = true;
    fail("");
    say("");
    setNotice("");
    if (bill)
      createDocument(source, bill, kind, period, wholeGroup ? bills : undefined)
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
  async function act(
    action: "print" | "draft" | "share" | "send" | "copy" | "jpg",
  ) {
    if (!doc || !r) return;
    say("");
    fail("");
    setNotice("");
    try {
      // Copy first, before anything waits, so the browser still counts the tap.
      if (action === "copy") {
        await copyImage(doc);
        say(
          "Copied " +
            doc.title.toLowerCase() +
            " " +
            doc.number +
            " as an image. Paste it into a text or email to the customer.",
        );
      }
      if (action === "jpg")
        download(imageFile(doc, await documentImage(doc, "image/jpeg")));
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
          : action === "copy" && e instanceof Error && e.name !== "Error"
            ? "Copying was blocked. Use Download JPG and attach the file."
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
                    {stay.state === "cancelled" && " · Cancelled"}
                  </option>
                ))}
              </select>
            </label>
            {group.length > 1 && (
              <label>
                Spaces
                <select
                  value={wholeGroup ? "group" : "one"}
                  onChange={(e) => setGrouped(e.target.value === "group")}
                >
                  <option value="one">Space {r.space} only</option>
                  <option value="group">
                    All {group.length} group spaces ·{" "}
                    {spaceRanges(group.map((s) => s.space))}
                  </option>
                </select>
              </label>
            )}
            <label>
              Document
              <select
                aria-label="Document"
                value={kind}
                onChange={(e) => choose(e.target.value as Kind)}
              >
                {letter ? (
                  <option value="Cancellation">Cancellation letter</option>
                ) : (
                  <>
                    {covered.every((s) => s.price != null) && (
                      <option>Invoice</option>
                    )}
                    {!wholeGroup && transactions.length > 0 && (
                      <option value="Receipt">Receipt</option>
                    )}
                    <option>Confirmation</option>
                  </>
                )}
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
                      {wholeGroup ? groupNumber(i) : invoiceNumber(r.id, i)} ·{" "}
                      {calendarDate(p.start)} – {calendarDate(p.end)}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {letter && ledger(d).paid(r) > 0 && (
              <p className="extraDays">
                {money(ledger(d).paid(r))} is still on record for this
                reservation, and the letter says so. If you owe it back, have a
                manager record the refund before you send the letter.
              </p>
            )}
            {!letter && covered.some((s) => s.price == null) && (
              <p>Set an agreed price to issue an invoice.</p>
            )}
            <div
              className="deliveryOptions"
              role="group"
              aria-label="Delivery method"
            >
              {(
                [
                  ["email", Mail, "Email"],
                  ["text", MessageSquare, "Text"],
                  ["link", Link2, "Link"],
                ] as const
              ).map(([value, Icon, name]) => (
                <button
                  key={value}
                  aria-pressed={mode === value}
                  onClick={() => {
                    setMode(value);
                    say("");
                    if (doc) fail("");
                  }}
                >
                  <Icon size={16} />
                  {name}
                </button>
              ))}
            </div>
            {mode === "link" ? (
              <DocumentLinks
                rental={r.id}
                wholeGroup={wholeGroup}
                kind={kind}
                period={period}
                doc={doc}
                phone={phone}
                setPhone={setPhone}
                email={to}
              />
            ) : texting ? (
              doc && (
                <TextDraft
                  key={key}
                  doc={doc}
                  stays={bills}
                  paid={bills.reduce((s, x) => s + ledger(source).paid(x), 0)}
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
                        : "Send " + kindName(kind)}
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
            <button disabled={!doc} onClick={() => act("copy")}>
              <ImageIcon size={17} />
              Copy image
            </button>
            <button disabled={!doc} onClick={() => act("jpg")}>
              <FileImage size={17} />
              Download JPG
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
