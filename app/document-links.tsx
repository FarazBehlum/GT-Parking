import { useEffect, useRef, useState } from "react";
import { Copy, Link2, Mail, MessageSquare } from "lucide-react";
import { call, calendarDate, day, localTrial, time } from "./model";
import { kindName, type CustomerDocument, type Kind } from "./invoice";
import { smsLink } from "./delivery";

type SentLink = {
  id: number;
  kind: Kind;
  wholeGroup: boolean;
  period: number | null;
  created: string;
  createdBy: string;
  expires: string;
  revoked: string | null;
  firstOpened: string | null;
  lastOpened: string | null;
  opens: number;
};
const validEmail = /^[a-zA-Z0-9._%+'-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

// A private web link to the current version of one document. The full link
// is shown once, when it is created; the database keeps only a hash.
export function DocumentLinks({
  rental,
  wholeGroup,
  kind,
  period,
  doc,
  phone,
  setPhone,
  email,
}: {
  rental: number;
  wholeGroup: boolean;
  kind: Kind;
  period?: number;
  doc?: CustomerDocument;
  phone: string;
  setPhone: (v: string) => void;
  email: string;
}) {
  const [links, setLinks] = useState<SentLink[]>();
  const [made, setMade] = useState<{
    id: number;
    url: string;
    expires: string;
  }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [confirming, setConfirming] = useState<number>();
  const urlField = useRef<HTMLInputElement>(null);
  const periodNumber = period === undefined ? null : period + 1;
  const scope = JSON.stringify([rental, wholeGroup, kind, periodNumber]);
  async function load() {
    setLinks((await call("documentLinks", { rental })) as SentLink[]);
  }
  useEffect(() => {
    setMade(undefined);
    setError("");
    setNotice("");
    setConfirming(undefined);
    if (!localTrial) load().catch((e) => setError((e as Error).message));
  }, [scope]);
  useEffect(() => {
    if (made) urlField.current?.focus();
  }, [made]);
  if (localTrial)
    return (
      <p className="linkNote">
        Customer links need the hosted app, where customers can open them. In
        the desktop trial, use Email or Text.
      </p>
    );
  const label = kindName(kind);
  const matching = (links || []).filter(
    (l) =>
      l.kind === kind &&
      l.wholeGroup === wholeGroup &&
      (l.period ?? null) === periodNumber,
  );
  async function create() {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await call("shareLink", {
        rental,
        kind,
        wholeGroup: wholeGroup ? "true" : "false",
        ...(periodNumber ? { period: periodNumber } : {}),
      });
      setMade({
        id: result.id,
        url: location.origin + "/d#" + result.token,
        expires: result.expires,
      });
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function turnOff(id: number) {
    setBusy(true);
    setError("");
    try {
      await call("revokeLink", { rental, link: id });
      if (made?.id === id) setMade(undefined);
      setConfirming(undefined);
      setNotice("Link turned off. The customer can no longer open it.");
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const message =
    made && doc
      ? [
          "GT Parking - " + doc.title + " " + doc.number,
          doc.summary,
          "View or download: " + made.url,
          "Questions? " + doc.phone,
        ].join("\n")
      : "";
  const sms = made ? smsLink(phone, message) : undefined;
  const to = email.trim();
  const mailto =
    made && doc
      ? "mailto:" +
        (validEmail.test(to) ? to : "") +
        "?subject=" +
        encodeURIComponent("GT Parking " + label + " " + doc.number) +
        "&body=" +
        encodeURIComponent(message)
      : undefined;
  return (
    <div className="docLinks">
      {made ? (
        <>
          <label>
            Customer link
            <input
              ref={urlField}
              readOnly
              value={made.url}
              onFocus={(e) => e.target.select()}
            />
          </label>
          <button
            className="primary"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(made.url);
                setNotice("Link copied.");
              } catch {
                setNotice("Select the link above and copy it.");
              }
            }}
          >
            <Copy size={16} />
            Copy link
          </button>
          <label>
            Customer phone
            <input
              type="tel"
              autoComplete="off"
              value={phone}
              placeholder="(954) 555-0123"
              onChange={(e) => setPhone(e.target.value)}
              aria-invalid={!!phone && !smsLink(phone, "x")}
            />
          </label>
          <a className="button" href={sms} aria-disabled={!sms}>
            <MessageSquare size={16} />
            Text link
          </a>
          <a className="button" href={mailto}>
            <Mail size={16} />
            Email link
          </a>
          <small>
            Anyone with this link can view this {label} until{" "}
            {calendarDate(day(made.expires))}. It always shows the current{" "}
            {kind === "Cancellation" ? "letter" : "balance"}. Customers don’t
            sign in.
          </small>
        </>
      ) : (
        <>
          <button className="primary" disabled={!doc || busy} onClick={create}>
            <Link2 size={17} />
            {busy ? "Creating link…" : "Create link"}
          </button>
          <small>
            A private link to this {label} that works for 30 days. Customers can
            view, download or print it without signing in.
          </small>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <p role="status" className="sentNotice">
        {notice && <span>{notice}</span>}
      </p>
      {matching.length > 0 && (
        <section className="sentLinks" aria-label={"Links for this " + label}>
          <h4>Links for this {label}</h4>
          <ul>
            {matching.map((l) => {
              const expired = Date.parse(l.expires) <= Date.now();
              const state = l.revoked ? "Off" : expired ? "Expired" : "Active";
              return (
                <li key={l.id}>
                  <span className={"linkState " + state.toLowerCase()}>
                    {state}
                  </span>
                  <span>
                    Created {time(l.created)} by {l.createdBy}
                  </span>
                  <span>
                    {l.opens
                      ? "Opened " +
                        (l.opens === 1 ? "once" : l.opens + " times") +
                        " · last " +
                        time(l.lastOpened!)
                      : "Not opened yet"}
                  </span>
                  <span>
                    {l.revoked
                      ? "Turned off " + time(l.revoked)
                      : (expired ? "Expired " : "Works until ") +
                        calendarDate(day(l.expires))}
                  </span>
                  {state === "Active" &&
                    (confirming === l.id ? (
                      <div
                        className="linkConfirm"
                        role="group"
                        aria-label="Turn off this link?"
                      >
                        <span>The customer won’t be able to open it.</span>
                        <button disabled={busy} onClick={() => turnOff(l.id)}>
                          Turn off link
                        </button>
                        <button
                          disabled={busy}
                          onClick={() => setConfirming(undefined)}
                        >
                          Keep it
                        </button>
                      </div>
                    ) : (
                      <button onClick={() => setConfirming(l.id)}>
                        Turn off…
                      </button>
                    ))}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
