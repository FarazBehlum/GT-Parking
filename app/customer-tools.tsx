import { useState } from "react";
import {
  call,
  confirmationNumber,
  day,
  money,
  sum,
  type Data,
  type Person,
} from "./model";

type Preview = {
  version: string;
  source: Person;
  kept: Person;
  result: Person;
  links: number;
  vehicles: number;
  stays: number;
  contacts: number;
  authorized: number;
  cases: number;
};
function Profile({ p, label }: { p: Person; label: string }) {
  return (
    <div className="mergeProfile">
      <small>
        {label} · #{p.id}
      </small>
      <strong>{p.name}</strong>
      <span>
        {[p.phone, p.email, p.billing_address].filter(Boolean).join(" · ") ||
          "No contact details"}
      </span>
      {p.notes && <span>{p.notes}</span>}
    </div>
  );
}
export function CustomerTools({
  d,
  current,
  company,
  busy,
  lock,
  back,
  done,
}: {
  d: Data;
  current: Person;
  company: boolean;
  busy: boolean;
  lock: (v: boolean) => void;
  back: () => void;
  done: (id: number) => Promise<void>;
}) {
  const [ids, choose] = useState<number[]>([]),
    [transfer, check] = useState<{
      version: string;
      links: number;
      net: number;
      count: number;
    }>();
  const [query, search] = useState(""),
    [selected, pick] = useState(0),
    [reverse, swap] = useState(false);
  const [preview, review] = useState<Preview>(),
    [error, fail] = useState(""),
    [confirmed, confirm] = useState(false);
  const [reason, explain] = useState(""),
    [code, type] = useState("");
  const target = d.customers.find((c) => c.id === selected);
  const keep = company ? !current.company : reverse;
  const dest = keep ? target : current,
    src = keep ? current : target;
  const options = d.customers.filter(
    (c) =>
      c.id !== current.id &&
      (company
        ? !!c.company !== !!current.company
        : !!c.company === !!current.company) &&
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
  function reset() {
    review(undefined);
    choose([]);
    check(undefined);
    explain("");
    type("");
    fail("");
    confirm(false);
  }
  async function submit() {
    if (!dest || !src || busy) return;
    lock(true);
    fail("");
    const pair = { keep: dest.id, source: src.id };
    try {
      if (company) {
        const args = {
          ...pair,
          personRevision: src.revision ?? "",
          companyRevision: dest.revision ?? "",
          confirmed: confirmed ? "on" : "off",
          stays: ids.join(","),
        };
        if (ids.length && !transfer) {
          check(await call("previewTransfer", args));
          return;
        }
        if (transfer)
          await call("transferStays", {
            ...args,
            version: transfer.version,
            confirm: code,
            reason: reason.trim(),
          });
        else
          await call("addToCompany", {
            ...pair,
            personRevision: src.revision ?? "",
            companyRevision: dest.revision ?? "",
            confirmed: confirmed ? "on" : "off",
          });
      } else if (!preview) {
        review(await call("previewMerge", pair));
        return;
      } else
        await call("mergeCustomers", {
          ...pair,
          version: preview.version,
          confirm: code,
          reason: reason.trim(),
        });
      await done(dest.id);
    } catch (e) {
      reset();
      fail((e as Error).message);
    } finally {
      lock(false);
    }
  }
  const linked = d.contacts.find(
    (c) => c.customer === dest?.id && c.person_id === src?.id,
  );
  return (
    <div className="customerTools">
      <button disabled={busy} onClick={back}>
        Back to customer
      </button>
      {!target ? (
        <>
          <Profile label="Current profile" p={current} />
          <label>
            {company
              ? current.company
                ? "Find an individual"
                : "Find a company"
              : "Find a duplicate"}
            <input
              type="search"
              placeholder="Name, phone, email, plate or ID"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </label>
          <small>
            {options.length} matches
            {options.length > 20
              ? " · Showing the first 20. Refine your search."
              : ""}
          </small>
          {options.slice(0, 20).map((c) => (
            <button
              className="mergeOption"
              key={c.id}
              onClick={() => {
                reset();
                pick(c.id);
                swap(false);
              }}
            >
              {c.name} · #{c.id}
              <small>
                {c.phone} {c.email}
              </small>
            </button>
          ))}
        </>
      ) : (
        dest &&
        src && (
          <>
            <button
              disabled={busy}
              onClick={() => {
                reset();
                pick(0);
              }}
            >
              Choose another profile
            </button>
            <Profile
              label={company ? "Company" : "Keep"}
              p={preview?.kept || dest}
            />
            <Profile
              label={company ? "Individual" : "Duplicate to remove"}
              p={preview?.source || src}
            />
            {company ? (
              <>
                <p>
                  {linked
                    ? "Already linked to this company."
                    : "Add this person as a company contact."}{" "}
                  Only selected stays and their billing move. Other stays and
                  the personal profile remain unchanged.
                </p>
                {linked?.authorized ? (
                  <p>Authorized driver</p>
                ) : (
                  <label>
                    <input
                      type="checkbox"
                      disabled={busy || !!transfer}
                      checked={confirmed}
                      onChange={(e) => confirm(e.target.checked)}
                    />{" "}
                    The company confirmed this person can drive for it.
                  </label>
                )}
                <h3>Personal stays ({ids.length} selected)</h3>
                {!d.rentals.some((r) => r.customer === src.id) && (
                  <small>No personal stays.</small>
                )}
                {d.rentals
                  .filter(
                    (r) =>
                      r.customer === src.id &&
                      (!transfer || ids.includes(r.id)),
                  )
                  .map((r) => (
                    <label className="mergeStay" key={r.id}>
                      <input
                        type="checkbox"
                        disabled={busy || !!transfer}
                        checked={ids.includes(r.id)}
                        onChange={(e) =>
                          choose(
                            e.target.checked
                              ? [...ids, r.id]
                              : ids.filter((i) => i !== r.id),
                          )
                        }
                      />
                      <span>
                        {confirmationNumber(r.id)} · Space {r.space} · {r.state}
                        <small>
                          {day(r.arrival)} ·{" "}
                          {money(
                            sum(d.payments.filter((p) => p.rental === r.id)),
                          )}{" "}
                          net paid{r.group_id ? " · Group " + r.group_id : ""}
                        </small>
                      </span>
                    </label>
                  ))}
                {transfer ? (
                  <>
                    <strong>
                      {ids.length} stays to {dest.name} · {money(transfer.net)}{" "}
                      net across {transfer.count} payment entries
                    </strong>
                    <p>
                      The company becomes the billing customer. Payments stay on
                      the same stays. Vehicle details are copied to the company.{" "}
                      {transfer.links} active document links will stop working.
                    </p>
                    <button
                      disabled={busy}
                      onClick={() => {
                        check(undefined);
                        type("");
                        explain("");
                      }}
                    >
                      Change selection
                    </button>
                    <label>
                      Reason for transfer
                      <input
                        value={reason}
                        maxLength={300}
                        onChange={(e) => explain(e.target.value)}
                      />
                    </label>
                    <label>
                      Type {dest.id} to confirm the company
                      <input
                        value={code}
                        inputMode="numeric"
                        autoComplete="off"
                        onChange={(e) => type(e.target.value)}
                      />
                    </label>
                    <button
                      className="primary"
                      disabled={
                        busy ||
                        code !== String(dest.id) ||
                        reason.trim().length < 3
                      }
                      onClick={submit}
                    >
                      Transfer selected stays
                    </button>
                  </>
                ) : (
                  <button
                    className="primary"
                    disabled={busy || (!!linked && !ids.length)}
                    onClick={submit}
                  >
                    {ids.length
                      ? "Preview transfer"
                      : linked
                        ? "Select stays to transfer"
                        : confirmed
                          ? "Add authorized driver"
                          : "Add company contact"}
                  </button>
                )}
              </>
            ) : (
              <>
                <button
                  disabled={busy}
                  onClick={() => {
                    reset();
                    swap(!reverse);
                  }}
                >
                  Switch which profile to keep
                </button>
                {!preview ? (
                  <button className="primary" disabled={busy} onClick={submit}>
                    Preview merge
                  </button>
                ) : (
                  <>
                    <Profile label="After merge" p={preview.result} />
                    <p>
                      Move {preview.stays} stays with their payments,{" "}
                      {preview.vehicles} vehicles, {preview.contacts} contacts (
                      {preview.authorized} authorized drivers) and{" "}
                      {preview.cases} reports. Company links follow the retained
                      profile.
                    </p>
                    <p>
                      <strong>
                        This permanently removes profile #{src.id}.
                      </strong>{" "}
                      {preview.links} active document links across both profiles
                      will stop working. Issue new links as needed.
                    </p>
                    <label>
                      Reason for merge
                      <input
                        maxLength={300}
                        value={reason}
                        onChange={(e) => explain(e.target.value)}
                      />
                    </label>
                    <label>
                      Type {src.id} to confirm removal
                      <input
                        inputMode="numeric"
                        autoComplete="off"
                        value={code}
                        onChange={(e) => type(e.target.value)}
                      />
                    </label>
                    <button
                      className="primary"
                      disabled={
                        busy ||
                        code !== String(src.id) ||
                        reason.trim().length < 3
                      }
                      onClick={submit}
                    >
                      Merge customers
                    </button>
                  </>
                )}
              </>
            )}
          </>
        )
      )}
      {busy && <p role="status">Working…</p>}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
