import { CombinedPayment, SavedInvoices } from "./combined-payment";
import { call } from "./model";
import { useMemo, useState } from "react";
import {
  activeCharges,
  confirmationNumber,
  money,
  type Data,
  type Person,
} from "./model";
import {
  createCombinedInvoice,
  invoiceLines,
  invoiceTotals,
  type CustomerDocument,
} from "./invoice";
import { download, emailDraft, printDocument } from "./delivery";

export function CombinedInvoice({
  d,
  payer,
  reload,
  back,
}: {
  d: Data;
  payer: Person;
  reload: () => Promise<void>;
  back: () => void;
}) {
  const [paying, pay] = useState("");
  const [profiles, setProfiles] = useState([payer.id]),
    [query, search] = useState("");
  const [keys, pick] = useState<string[]>([]),
    [recipient, address] = useState(payer.email || "");
  const [ready, setReady] = useState<{ key: string; doc: CustomerDocument }>(),
    [busy, lock] = useState(false),
    [error, fail] = useState(""),
    [message, say] = useState("");
  const [confirmed, confirm] = useState(false);
  const excluded = new Set(d.reportScope?.stays);
  const stays = d.rentals.filter(
    (r) => r.state !== "cancelled" && r.price != null && !excluded.has(r.id),
  );
  const lines = useMemo(
    () =>
      invoiceLines(
        d,
        stays.filter((r) => profiles.includes(r.customer)),
      ),
    [d, profiles],
  );
  const matches = d.customers.filter(
    (c) =>
      !profiles.includes(c.id) &&
      [
        c.name,
        c.phone,
        c.email,
        "#" + c.id,
        ...d.vehicles.filter((v) => v.customer === c.id).map((v) => v.plate),
      ]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const selected = lines.filter((l) => keys.includes(l.key));
  const total = invoiceTotals(selected);
  const other = selected.some((l) => l.bill.customer !== payer.id);
  const snapshot = JSON.stringify([
    payer,
    selected,
    selected.map((l) => d.vehicles.find((v) => v.id === l.bill.vehicle)),
  ]);
  const doc = ready?.key === snapshot ? ready.doc : undefined;
  function update(next: string[]) {
    pick([...new Set(next)]);
    confirm(false);
    setReady(undefined);
    fail("");
    say("");
  }
  async function run(action: "prepare" | "share" | "draft" | "print") {
    lock(true);
    fail("");
    say("");
    try {
      if (action === "prepare") {
        if (keys.length !== selected.length)
          throw Error(
            "A selected stay changed. Review the list and select again.",
          );
        const invoice = await createCombinedInvoice(d, payer.id, selected);
        await call("combinedInvoice", {
          payer: payer.id,
          number: invoice.number,
          lines: JSON.stringify(
            selected.map((l) => ({
              rental: l.bill.id,
              month: l.index + 1,
              customer: l.bill.customer,
              gross: Math.round(l.due * 100) + Math.round(l.received * 100),
              due: Math.round(l.due * 100),
            })),
          ),
        });
        setReady({ key: snapshot, doc: invoice });
      } else if (doc) {
        if (action === "print") await printDocument(doc);
        if (action === "share")
          await navigator.share({
            files: [doc.file],
            title: doc.title + " " + doc.number,
            text: doc.summary,
          });
        if (action === "draft") {
          download(await emailDraft(recipient.trim(), doc));
          say(
            "Open the downloaded email draft in your mail app, check the recipient and send. The PDF is attached.",
          );
        }
      }
    } catch (e) {
      if ((e as Error).name !== "AbortError") fail((e as Error).message);
    } finally {
      lock(false);
    }
  }
  if (paying)
    return (
      <CombinedPayment
        key={paying}
        d={d}
        payer={payer.id}
        number={paying}
        reload={reload}
        back={() => {
          pay("");
          setReady(undefined);
        }}
      />
    );
  return (
    <div className="customerTools">
      <button disabled={busy} onClick={doc ? () => setReady(undefined) : back}>
        {doc ? "Edit selection" : "Back to customer"}
      </button>
      <div className="mergeProfile">
        <small>Bill to · #{payer.id}</small>
        <strong>{payer.name}</strong>
        <span>{payer.billing_address}</span>
      </div>
      {!doc && (
        <>
          <SavedInvoices payer={payer.id} open={pay} />
          <p>
            Choose stays or billing periods, including those on other profiles.
            This creates one invoice without changing bookings or moving
            payments. Preview saves the invoice number and selected billing
            periods for later payments.
          </p>
          <label>
            Add another profile
            <input
              type="search"
              value={query}
              onChange={(e) => search(e.target.value)}
              placeholder="Name, phone, email, plate or ID"
            />
          </label>
          {query.trim() &&
            (!matches.length ? (
              <small>No other matching profiles.</small>
            ) : (
              matches.slice(0, 12).map((c) => (
                <button
                  key={c.id}
                  className="mergeOption"
                  onClick={() => {
                    setProfiles([...profiles, c.id]);
                    search("");
                    confirm(false);
                  }}
                >
                  Add {c.name} · #{c.id}
                  <small>
                    {c.phone} {c.email}
                  </small>
                </button>
              ))
            ))}
          {profiles.map((id) => {
            const rows = lines.filter((l) => l.bill.customer === id);
            const all = rows.every((l) => keys.includes(l.key));
            const rest = keys.filter((k) => !rows.some((l) => l.key === k));
            return (
              <section key={id}>
                <h3>
                  {d.customers.find((c) => c.id === id)?.name} · #{id}
                </h3>
                <div className="accountBar">
                  {!!rows.length && (
                    <>
                      <button
                        onClick={() =>
                          update(
                            all ? rest : [...rest, ...rows.map((l) => l.key)],
                          )
                        }
                      >
                        {all ? "Clear profile" : "Select all"}
                      </button>
                      <button
                        onClick={() =>
                          update([
                            ...rest,
                            ...rows.filter((l) => l.due > 0).map((l) => l.key),
                          ])
                        }
                      >
                        Outstanding only
                      </button>
                    </>
                  )}
                  {id !== payer.id && (
                    <button
                      onClick={() => {
                        setProfiles(profiles.filter((i) => i !== id));
                        update(rest);
                      }}
                    >
                      Remove profile
                    </button>
                  )}
                </div>
                {!rows.length && <p>No priced stays available.</p>}
                {rows.map((l) => {
                  const v = d.vehicles.find((v) => v.id === l.bill.vehicle);
                  return (
                    <div key={l.key} className="invoicePick">
                      <label className="mergeStay">
                        <input
                          type="checkbox"
                          checked={keys.includes(l.key)}
                          onChange={(e) =>
                            update(
                              e.target.checked
                                ? [...keys, l.key]
                                : keys.filter((k) => k !== l.key),
                            )
                          }
                        />
                        <span>
                          <strong>
                            Space {l.bill.space} ·{" "}
                            {v?.plate ||
                              v?.unit ||
                              confirmationNumber(l.bill.id)}
                          </strong>
                          <small>
                            {confirmationNumber(l.bill.id)} · {l.period.start} –{" "}
                            {l.period.end || "Open-ended"}
                          </small>
                          {l.due < 0 ? "Credit " : "Balance "}
                          {money(Math.abs(l.due))}
                        </span>
                      </label>
                      <small>
                        Parking {money(l.bill.price)} · Extras {money(l.extras)}{" "}
                        · Discounts {money(l.discount)} · Net paid{" "}
                        {money(l.received)}
                      </small>
                      {activeCharges(l.bill).map((c) => (
                        <small key={c.id}>
                          {c.description} · {money(c.amount)}
                        </small>
                      ))}
                    </div>
                  );
                })}
              </section>
            );
          })}
          <small>
            Cancelled, unpriced and test stays are excluded. Select only the
            periods you intend to bill. Credits offset the combined balance.
          </small>
        </>
      )}
      <div className="mergeProfile" role="status">
        <b>
          {new Set(selected.map((l) => l.bill.id)).size} stays ·{" "}
          {selected.length} billing periods
        </b>
        <span>
          Parking {money(total.base)} · Extras {money(total.extras)}
        </span>
        <span>
          Discounts {money(total.discount)} · Net paid {money(total.paid)}
        </span>
        <strong>
          {total.balance < 0 ? "Credit" : "Balance due"}{" "}
          {money(Math.abs(total.balance))}
        </strong>
      </div>
      {!doc ? (
        <>
          {other && (
            <label className="mergeStay">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => confirm(e.target.checked)}
              />
              I confirmed {payer.name} may receive the selected vehicle and
              billing details from the other profiles.
            </label>
          )}
          <button
            className="primary"
            disabled={busy || !selected.length || (other && !confirmed)}
            onClick={() => run("prepare")}
          >
            Preview combined invoice
          </button>
        </>
      ) : (
        <>
          <strong>{doc.number}</strong>
          <button className="primary" onClick={() => pay(doc.number)}>
            Record payment
          </button>
          <label>
            Recipient email
            <input
              type="email"
              value={recipient}
              onChange={(e) => address(e.target.value)}
            />
          </label>
          <div className="accountBar">
            <button
              className="primary"
              disabled={busy}
              onClick={() => run("draft")}
            >
              Download email draft
            </button>
            {navigator.canShare?.({ files: [doc.file] }) && (
              <button disabled={busy} onClick={() => run("share")}>
                Share PDF
              </button>
            )}
            <button onClick={() => download(doc.file)}>Download PDF</button>
            <button onClick={() => run("print")}>Print</button>
          </div>
          <small>
            The draft includes one PDF. Review and send it from your mail app.
          </small>
          {doc.pages.map((src, i) => (
            <img
              key={i}
              src={src}
              alt={"Invoice page " + (i + 1)}
              style={{ width: "100%", height: "auto" }}
            />
          ))}
        </>
      )}
      {busy && <p role="status">Preparing invoice…</p>}
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
