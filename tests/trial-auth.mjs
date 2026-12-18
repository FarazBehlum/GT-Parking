import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import configure from "../tools/trial-auth.cjs";
const db = new PGlite();
try {
  for (const [, file] of readFileSync("tests/db.mjs", "utf8")
    .split("const call =")[0]
    .matchAll(/"([^"]+\.sql)"/g))
    await db.exec(readFileSync(file, "utf8"));
  let now = Date.now();
  const admin = { name: "Test Admin", email: "admin@example.test" },
    password = "A fictional test passphrase";
  const auth = configure(admin, () => now);
  function client(ticket) {
    let key = "";
    return async (op, p = {}) => {
      const data = await auth(
        db,
        ticket,
        key,
        op,
        p,
        async () =>
          (
            await db.query("select parking($1,$2) as d", [
              op,
              JSON.stringify(p),
            ])
          ).rows[0].d,
      );
      if (data.key) key = data.key;
      return data;
    };
  }
  const a = client("a"),
    b = client("b"),
    c = client("c");
  await assert.rejects(a("read"), /locked/);
  assert.equal((await a("localStatus")).setup, true);
  await a("localSetup", { ...admin, password });
  await assert.rejects(c("localSetup", { ...admin, password }), /Reload/);
  const before = await a("read");
  const employee = {
    name: "Test Clerk",
    email: "staff@example.test",
    role: "staff",
    reason: "Test access",
  };
  const { code } = await a("localInvite", employee);
  await b("localActivate", { ...employee, code, password });
  await assert.rejects(
    c("localActivate", { ...employee, code, password }),
    /activation code/,
  );
  const staff = await b("read");
  assert.notEqual(staff.me, before.me);
  assert(!JSON.stringify(staff).includes(employee.email));
  assert(!JSON.stringify(staff).includes(code));
  assert.deepEqual(before.payments, staff.payments);
  await assert.rejects(b("localInvite", employee), /Administrator/);
  await assert.rejects(b("refund"), /manager required/);
  const id = staff.me,
    update = { ...employee, id, version: 1, role: "manager" };
  await assert.rejects(a("employee", { ...update, id: before.me }), /another/);
  await assert.rejects(
    a("employee", {
      ...update,
      id: before.employees.find((e) => e.id !== before.me).id,
    }),
    /another/,
  );
  await a("employee", update);
  await assert.rejects(b("read"), /locked/);
  await b("localLogin", { ...employee, password });
  assert.equal(
    (await b("read")).employees.find((e) => e.id === id).role,
    "manager",
  );
  const reset = await a("localReset", { id });
  await assert.rejects(b("read"), /locked/);
  await assert.rejects(b("localLogin", { ...employee, password }), /Check/);
  await b("localActivate", { ...employee, password, code: reset.code });
  await a("employee", { ...update, version: 2, role: "disabled" });
  await assert.rejects(b("read"), /locked/);
  await assert.rejects(b("localLogin", { ...employee, password }), /Check/);
  const events = (
    await db.query(
      "select employee,details from events where action='employee' order by id desc limit 4",
    )
  ).rows;
  assert.equal(events.length, 4);
  assert(events.every((e) => e.employee === before.me));
  assert(!JSON.stringify(events).includes(reset.code));
  const duplicate = { ...employee, email: "duplicate@example.test" };
  const invite = await a("localInvite", duplicate);
  await c("localActivate", { ...duplicate, password, code: invite.code });
  const targetId = (await c("read")).me;
  await a("deleteEmployee", {
    id: targetId,
    confirm: targetId,
    reason: "Duplicate",
    version: 1,
  });
  await assert.rejects(c("read"), /locked/);
  await assert.rejects(c("localLogin", { ...duplicate, password }), /Check/);
  now += 45 * 60_000 - 1;
  await a("localCheck");
  await a("read");
  now += 1;
  await assert.rejects(a("read"), /locked/);
  await a("localLogin", { ...admin, password });
  await a("localLogout");
  await assert.rejects(a("localCheck"), /locked/);
  console.log(
    "Trial authentication, attribution, access changes, revocation and idle lock passed",
  );
} finally {
  await db.close();
}
