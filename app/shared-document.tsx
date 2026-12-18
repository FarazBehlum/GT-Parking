"use client";
import "./shared-document.css";
import { useEffect, useRef, useState } from "react";
import { Download, Mail, Phone, Printer } from "lucide-react";
import { calendarDate, call, day, type Data } from "./model";
import {
  createDocument,
  prepareDocument,
  type CustomerDocument,
  type Kind,
} from "./invoice";
import { download, printDocument } from "./delivery";

type Shared = Pick<Data, "rentals" | "customers" | "vehicles" | "payments"> & {
  kind: Kind;
  wholeGroup: boolean;
  period: number | null;
  expires: string;
};
const office = { phone: "(864) 524-8244", dial: "+18645248244" };

// The page a customer opens from a document link. No sign-in: the code in
// the link is checked by the database, which returns only this document.
export function SharedDocument() {
  const [doc, setDoc] = useState<CustomerDocument>();
  const [expires, setExpires] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  // Each visit counts as one open, even when React runs the effect twice.
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const token = location.hash.slice(1);
    (async () => {
      if (!token)
        throw Error(
          "This link is incomplete. Open the full link from your message.",
        );
      const shared = (await call("sharedDocument", { token })) as Shared;
      const d = {
        ...shared,
        spaces: [],
        desk: [],
        activity: [],
        employees: [],
        contacts: [],
        expenses: [],
        me: "",
      } as unknown as Data;
      const { period, bills, source, kind } = prepareDocument(
        d,
        d.rentals,
        shared.kind,
        shared.period ? shared.period - 1 : undefined,
      );
      if (!bills.length) throw Error("This document is no longer available.");
      setDoc(
        await createDocument(
          source,
          bills[0],
          kind,
          period,
          shared.wholeGroup ? bills : undefined,
        ),
      );
      setExpires(shared.expires);
    })().catch((e) =>
      setError(
        String((e as Error).message || e).replace(
          /^(Failed to fetch|NetworkError.*|Load failed)$/,
          "We couldn’t reach GT Parking. Check your connection and reload.",
        ),
      ),
    );
  }, []);
  // Pasting another link into the same tab changes only the part after #.
  useEffect(() => {
    const reload = () => location.reload();
    window.addEventListener("hashchange", reload);
    return () => window.removeEventListener("hashchange", reload);
  }, []);
  useEffect(() => {
    if (doc) document.title = doc.title + " " + doc.number + " · GT Parking";
  }, [doc]);
  return (
    <main className="shared">
      <div className="sharedBrand" translate="no">
        <span className="loginMark" aria-hidden="true">
          GT
        </span>
        <div>
          <strong>GT Truck Parking</strong>
          <small>Pompano Beach, Florida</small>
        </div>
      </div>
      <section className="sharedCard" aria-live="polite">
        {doc ? (
          <>
            <p className="sharedNumber">{doc.number}</p>
            <h1>{doc.title}</h1>
            <p className="sharedStatus">{doc.summary}</p>
            <div className="sharedActions">
              <button className="primary" onClick={() => download(doc.file)}>
                <Download size={18} aria-hidden="true" />
                Download PDF
              </button>
              <button
                onClick={() =>
                  printDocument(doc).catch((e) =>
                    setNotice((e as Error).message),
                  )
                }
              >
                <Printer size={18} aria-hidden="true" />
                Print
              </button>
            </div>
            {notice && <p role="alert">{notice}</p>}
            <p className="sharedNote">
              This page always shows the latest version.
              {expires &&
                " The link works until " + calendarDate(day(expires)) + "."}
            </p>
          </>
        ) : error ? (
          <>
            <h1>Link unavailable</h1>
            <p role="alert">{error}</p>
          </>
        ) : (
          <p role="status" className="sharedLoading">
            Opening your document…
          </p>
        )}
      </section>
      {doc && (
        <div className="sharedPages">
          {doc.pages.map((src, i) => (
            <img
              src={src}
              alt={doc.title + " " + doc.number + " page " + (i + 1)}
              key={i}
            />
          ))}
        </div>
      )}
      <footer className="sharedContact">
        <span>Questions about this document?</span>
        <a href={"tel:" + office.dial}>
          <Phone size={16} aria-hidden="true" />
          {office.phone}
        </a>
        {doc && (
          <a href={"mailto:" + doc.officeEmail}>
            <Mail size={16} aria-hidden="true" />
            Email the office
          </a>
        )}
      </footer>
    </main>
  );
}
