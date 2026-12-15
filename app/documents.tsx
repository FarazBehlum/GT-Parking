import { useState, useEffect } from "react";
import { Download, Mail, Printer, Share2 } from "lucide-react";
import { ledger, calendarDate, day, type Data, type Rental } from "./model";
import type { CustomerDocument, Kind } from "./invoice";
import { download, emailDraft, printDocument } from "./delivery";

export function Documents({
  d,
  customerId,
  initial,
  back,
}: {
  d: Data;
  customerId: number;
  initial?: Rental;
  back: () => void;
}) {
  const stays = d.rentals.filter(
    (a) => a.customer === customerId && a.state !== "cancelled",
  );
  const [id, setId] = useState(initial?.id ?? stays[0]?.id);
  const r = stays.find((a) => a.id === id);
  const person = ledger(d).customer(customerId);
  const [to, setTo] = useState(person.email || "");
  const [choice, choose] = useState<Kind>("Invoice");
  const transactions = d.payments.filter((p) => p.rental === id);
  const kind =
    r?.price == null
      ? "Confirmation"
      : choice === "Receipt" && !transactions.length
        ? "Invoice"
        : choice;
  const [ready, setReady] = useState<{ key: string; doc: CustomerDocument }>();
  const [message, say] = useState("");
  const [error, fail] = useState("");
  const key = JSON.stringify([
    r,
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
    if (r)
      import("./invoice")
        .then((m) => m.createDocument(d, r, kind))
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
  async function act(action: "print" | "draft" | "share") {
    if (!doc) return;
    say("");
    fail("");
    try {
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
        <h3>{person.name}</h3>
        {r ? (
          <>
            <label>
              Parking stay
              <select
                value={id}
                onChange={(e) => {
                  setId(Number(e.target.value));
                  choose("Invoice");
                }}
              >
                {stays.map((stay) => (
                  <option value={stay.id} key={stay.id}>
                    #{stay.id} · Space {stay.space} ·{" "}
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
            {r.price == null && <p>Set an agreed price to issue an invoice.</p>}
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
                }}
              />
            </label>
            <button
              className="primary"
              disabled={!doc || !to.trim()}
              onClick={() => act("draft")}
            >
              <Mail size={17} />
              Create email draft
            </button>
            <small>
              Downloads an email with the PDF attached for review before
              sending.
            </small>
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
