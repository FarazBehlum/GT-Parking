import { useState } from "react";
import {
  call,
  confirmationNumber,
  day,
  ledger,
  money,
  type Data,
} from "./model";

export function financialData(d: Data): Data {
  const scope = d.reportScope;
  if (!scope) return d;
  const tests = new Set(scope.stays),
    expenses = new Set(scope.expenses);
  return {
    ...d,
    rentals: d.rentals.filter((r) => !tests.has(r.id)),
    payments: d.payments.filter((p) => !tests.has(p.rental)),
    expenses: d.expenses.filter((e) => !expenses.has(e.id)),
  };
}

export function ReportScope({
  source,
  reload,
  manage,
}: {
  source: Data;
  reload: () => Promise<void>;
  manage: boolean;
}) {
  const [query, search] = useState(""),
    [category, select] = useState("Included"),
    [busy, lock] = useState(false),
    [message, notify] = useState("");
  const scope = source.reportScope;
  if (!scope) return null;
  const { customer } = ledger(source);
  const records = [
    ...source.rentals.map((r) => ({
      kind: "stay",
      id: r.id,
      reference: confirmationNumber(r.id),
      title: customer(r.customer).name,
      description: "Space " + r.space + " · " + day(r.arrival),
      test: scope.stays.includes(r.id),
      price: r.price,
    })),
    ...source.expenses.map((e) => ({
      kind: "expense",
      id: e.id,
      reference: "Expense " + e.id,
      title: e.category,
      description: e.day + " · " + e.description,
      test: scope.expenses.includes(e.id),
      price: e.amount,
    })),
  ];
  const testCount = scope.stays.length + scope.expenses.length;
  const rows = records.filter(
    (x) =>
      (category === "All" || x.test === (category === "Test")) &&
      [x.reference, x.title, x.description]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  return (
    <details className="reportScope">
      <summary>
        Real transactions only{" "}
        <span>
          {testCount} test records excluded · {manage ? "Manage" : "Review"}
        </span>
      </summary>
      <p>
        New stays and expenses are included automatically. Excluding a stay also
        excludes its payments, discounts and refunds. This does not change the
        booking or release the space.
      </p>
      <div className="scopeTools">
        <input
          type="search"
          aria-label="Find reporting records"
          placeholder="Confirmation, name, space or expense"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        <select
          aria-label="Reporting status"
          value={category}
          onChange={(e) => select(e.target.value)}
        >
          <option>Included</option>
          <option>Test</option>
          <option>All</option>
        </select>
      </div>
      <p role="status">{message || rows.length + " matching records"}</p>
      <div className="scopeList">
        {rows.map((x) => (
          <div key={x.kind + x.id}>
            <div>
              <b>
                {x.reference} · {x.title}
              </b>
              <small>
                {x.description} ·{" "}
                {x.price == null ? "Unpriced" : money(x.price)} ·{" "}
                {x.test ? "Test" : "Included"}
              </small>
            </div>
            {manage && (
              <button
                disabled={busy}
                onClick={async () => {
                  const action = x.test
                    ? "Include in reports"
                    : "Exclude as test";
                  if (
                    !confirm(
                      action + " — " + x.reference + " · " + x.title + "?",
                    )
                  )
                    return;
                  lock(true);
                  notify("");
                  try {
                    await call("reportingDecision", {
                      kind: x.kind,
                      id: x.id,
                      test: x.test ? 0 : 1,
                      version: scope.version,
                    });
                    await reload();
                    notify(
                      x.reference +
                        (x.test
                          ? " included in reports."
                          : " excluded as test."),
                    );
                  } catch (e) {
                    notify((e as Error).message);
                  } finally {
                    lock(false);
                  }
                }}
              >
                {x.test ? "Include in reports" : "Exclude as test"}
              </button>
            )}
          </div>
        ))}
      </div>
    </details>
  );
}
