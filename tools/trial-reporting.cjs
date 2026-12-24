// Only the isolated Windows trial supplies a private list of test reservation IDs.
// No classification is inferred from a customer's name, plate or payment amount.
module.exports = function trialReporting(initialTests) {
  if (!Array.isArray(initialTests) || !initialTests.every(Number.isSafeInteger))
    throw Error("Missing trial reporting policy");
  function reject(message) {
    throw Object.assign(Error(message), { code: "P0001" });
  }
  async function scope(db) {
    const stays = new Set(initialTests),
      expenses = new Set();
    let version = 0;
    if (
      (await db.query("select to_regclass('trial_reporting.decisions') as log"))
        .rows[0].log
    ) {
      const changes = await db.query(
        "select id,kind,item,test from trial_reporting.decisions order by id",
      );
      for (const change of changes.rows) {
        const set = change.kind === "stay" ? stays : expenses;
        if (change.test) set.add(change.item);
        else set.delete(change.item);
        version = change.id;
      }
    }
    return { version, stays: [...stays], expenses: [...expenses] };
  }
  async function decide(db, p, policy) {
    if (p.version !== policy.version)
      reject("Report settings changed. Refresh and try again.");
    if (
      !["stay", "expense"].includes(p.kind) ||
      ![0, 1].includes(p.test) ||
      !Number.isSafeInteger(p.id)
    )
      reject("Invalid report selection.");
    const {
      rows: [{ data }],
    } = await db.query("select parking('read','{}') as data");
    if (!data.employees.some((e) => e.id === data.me && e.role === "admin"))
      reject("Admin access required.");
    const stay = p.kind === "stay";
    if (!(stay ? data.rentals : data.expenses).some((x) => x.id === p.id))
      reject("Record unavailable.");
    if (
      stay &&
      (
        await db.query(
          "select 1 from public.payments p join public.daily_closes c on c.business_day=(p.created at time zone 'America/New_York')::date where p.rental=$1 limit 1",
          [p.id],
        )
      ).rows.length
    )
      reject(
        "This stay has receipts on a closed day. Keep the original reconciliation intact.",
      );
    await db.transaction(async (tx) => {
      await tx.exec(`create schema if not exists trial_reporting;
        create table if not exists trial_reporting.decisions(
          id integer generated always as identity primary key,
          kind text not null check(kind in ('stay','expense')), item integer not null,
          test boolean not null, actor uuid not null, recorded timestamptz not null default clock_timestamp()
        );`);
      await tx.query(
        "insert into trial_reporting.decisions(kind,item,test,actor) values($1,$2,$3,auth.uid())",
        [p.kind, p.id, !!p.test],
      );
    });
    return { saved: true };
  }
  // The trial serializes commands, including report decisions and closes.
  async function close(db, p, policy) {
    if (p.scopeVersion !== policy.version)
      reject("Report settings changed. Refresh and recount.");
    const {
      rows: [{ data }],
    } = await db.query("select parking('read','{}') as data");
    const date = p.day;
    if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date))
      reject("Choose a business date.");
    const {
      rows: [result],
    } = await db.query(
      `select
      $1::date <= (now() at time zone 'America/New_York')::date as valid,
      coalesce(max(id),0) as last,
      jsonb_build_object('Cash',coalesce(sum(amount) filter(where method='Cash'),0),
                          'Zelle',coalesce(sum(amount) filter(where method='Zelle'),0),
                          'Square',coalesce(sum(amount) filter(where method='Square'),0)) as expected
      from public.payments where method<>'Third-party site' and created >= ($1::date::timestamp at time zone 'America/New_York')
      and created < (($1::date+1)::timestamp at time zone 'America/New_York')
      and not (rental=any(array(select jsonb_array_elements_text($2::jsonb)::integer)))`,
      [date, JSON.stringify(policy.stays)],
    );
    if (!result.valid) reject("Choose today or an earlier day.");
    if (Number(result.last) !== p.lastReceipt)
      reject("Receipts changed. Refresh and recount.");
    if (
      data.closes.some(
        (c) => c.business_day === date && c.last_receipt === p.lastReceipt,
      )
    )
      reject("Already closed. Refresh to see the saved count.");
    const counted = {},
      reason = String(p.reason || "").trim();
    for (const method of ["Cash", "Zelle", "Square"]) {
      if (!/^-?\d{1,10}(\.\d{1,2})?$/.test(String(p[method])))
        reject("Enter all three amounts to the cent.");
      counted[method] = Number(p[method]);
      if (counted[method] !== result.expected[method] && !reason)
        reject("Explain the difference before closing.");
    }
    await db.query(
      "insert into public.daily_closes(business_day,employee,last_receipt,expected,counted,explanation) values($1,auth.uid(),$2,$3,$4,$5)",
      [
        date,
        p.lastReceipt,
        JSON.stringify(result.expected),
        JSON.stringify(counted),
        reason || null,
      ],
    );
    return { closed: date };
  }
  return async function execute(db, fn, op, p) {
    if (op === "customerHistory") {
      const sql = require("node:fs").readFileSync(
        require("node:path").join(__dirname, "customer-history.sql"),
        "utf8",
      );
      return (await db.query(sql, [p.customer])).rows[0].data;
    }
    const policy = await scope(db);
    if (op === "reportingDecision") return decide(db, p, policy);
    if (op === "closeDay") return close(db, p, policy);
    const {
      rows: [{ data }],
    } = await db.query("select " + fn + "($1,$2) as data", [
      op,
      JSON.stringify(p),
    ]);
    if (op === "read") data.reportScope = policy;
    if (op === "performance") {
      const excluded = new Set(policy.stays);
      data.rentals = data.rentals.filter((r) => !excluded.has(r.id));
      data.payments = data.payments.filter((x) => !excluded.has(x.rental));
      data.moves = data.moves.filter((x) => !excluded.has(x.rental));
      data.expenses = data.expenses.filter(
        (x) => !policy.expenses.includes(x.id),
      );
      const ids = new Set(data.payments.map((p) => String(p.id)));
      for (const id of Object.keys(data.receiptSpaces))
        if (!ids.has(id)) delete data.receiptSpaces[id];
    }
    return data;
  };
};
