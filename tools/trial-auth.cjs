// Embed only in the serialized loopback runner, behind Windows launch verification.
module.exports = function configure(first, now = Date.now) {
  const crypto = require("node:crypto");
  const derive = require("node:util").promisify(crypto.scrypt);
  const sessions = new Map(),
    attempts = new Map();
  const idle = 45 * 60_000;
  function fail(message) {
    throw Object.assign(Error(message), { code: "P0001" });
  }
  const locked = () => fail("Trial locked. Sign in again.");
  const random = () => crypto.randomBytes(24).toString("base64url");
  const digest = (value) =>
    crypto.createHash("sha256").update(value).digest("hex");
  const hash = (password, salt) =>
    derive(password, salt, 64, {
      N: 131072,
      r: 8,
      p: 1,
      maxmem: 256 * 1024 * 1024,
    });
  async function passwordFields(password) {
    if (
      typeof password !== "string" ||
      password.trim().length < 15 ||
      password.length > 128
    )
      fail("Use 15 to 128 characters.");
    if (
      /^(?:password|letmein|qwerty|welcome|admin|123456|gtparking|gttruckparking|iloveyou|passwords|changeme|correcthorsebatterystaple)+[0-9]*$/.test(
        password.toLowerCase().replace(/[^a-z0-9]/g, ""),
      ) ||
      /^(.{1,6})\1+$/.test(password)
    )
      fail("Choose a less predictable, unique passphrase.");
    const salt = random();
    return [salt, (await hash(password, salt)).toString("hex")];
  }
  const one = async (db, sql, args = []) => (await db.query(sql, args)).rows[0];
  function revoke(id) {
    for (const [key, s] of sessions) if (s.id === id) sessions.delete(key);
  }
  function grant(ticket, id) {
    const key = random();
    sessions.set(ticket, { id, key, last: now() });
    return { key };
  }
  return async function authorize(db, ticket, key, op, p, execute) {
    if (!ticket) locked();
    for (const [t, s] of sessions)
      if (now() - s.last >= idle) sessions.delete(t);
    const email = String(p.email || "")
      .trim()
      .toLowerCase();
    if (
      op === "localStatus" ||
      op === "localSetup" ||
      op === "localLogin" ||
      op === "localActivate"
    ) {
      const exists = (
        await one(
          db,
          "select to_regclass('auth.trial_accounts') is not null as ok",
        )
      ).ok;
      if (op === "localStatus")
        return exists ? { setup: false } : { setup: true, ...first };
      if (op === "localSetup") {
        if (exists || email !== first.email.toLowerCase())
          fail("Reload and sign in.");
        const id = crypto.randomUUID(),
          fields = await passwordFields(p.password);
        await db.transaction(async (tx) => {
          await tx.exec(
            "create table auth.trial_accounts(id uuid primary key references auth.users(id),email text unique not null,salt text,secret text,challenge text,expires bigint)",
          );
          await tx.query("insert into auth.users(id) values ($1)", [id]);
          await tx.query(
            "insert into public.employees(id,name,role) values ($1,$2,'admin')",
            [id, first.name],
          );
          await tx.query(
            "insert into auth.trial_accounts(id,email,salt,secret) values ($1,$2,$3,$4)",
            [id, email, ...fields],
          );
        });
        return grant(ticket, id);
      }
      if (!exists) locked();
      if (
        typeof p.password !== "string" ||
        p.password.length > 128 ||
        email.length > 254
      )
        fail("Check your sign-in details.");
      for (const [k, v] of attempts) if (now() >= v.until) attempts.delete(k);
      const attempt = attempts.get(email) || {
        count: 0,
        until: now() + 300000,
      };
      if (attempt.count >= 5 || attempts.size > 100)
        fail("Too many attempts. Try again in five minutes.");
      attempt.count++;
      attempts.set(email, attempt);
      const row = await one(
        db,
        "select a.* from auth.trial_accounts a join public.employees e using(id) where a.email=$1 and e.role <> 'disabled'",
        [email],
      );
      if (op === "localActivate") {
        if (
          !row?.challenge ||
          Number(row.expires) <= now() ||
          digest(String(p.code).trim()) !== row.challenge
        )
          fail("Check your email and activation code or request a new code.");
        const fields = await passwordFields(p.password);
        await db.query(
          "update auth.trial_accounts set salt=$2,secret=$3,challenge=null,expires=null where id=$1",
          [row.id, ...fields],
        );
        revoke(row.id);
      } else {
        const actual = await hash(p.password, row?.salt || random());
        if (
          !row?.secret ||
          !crypto.timingSafeEqual(actual, Buffer.from(row.secret, "hex"))
        )
          fail("Check your email and password or contact an administrator.");
      }
      attempts.delete(email);
      return grant(ticket, row.id);
    }
    const session = sessions.get(ticket);
    if (!session || session.key !== key) locked();
    if (op === "localLogout") {
      sessions.delete(ticket);
      return {};
    }
    const actor = await one(
      db,
      "select role from public.employees where id=$1",
      [session.id],
    );
    if (!actor || actor.role === "disabled") locked();
    if (op === "localCheck") return {};
    if (op === "localTouch") {
      session.last = now();
      return {};
    }
    await db.query("select set_config('demo.actor',$1,false)", [session.id]);
    if (
      ["localInvite", "localReset", "employee", "deleteEmployee"].includes(op)
    ) {
      if (actor.role !== "admin") fail("Administrator access required.");
      const invite = op === "localInvite",
        id = invite ? crypto.randomUUID() : p.id;
      const target =
        !invite &&
        (await one(
          db,
          "select e.id,e.role,a.email from auth.trial_accounts a join public.employees e using(id) where e.id=$1",
          [id],
        ));
      if (!invite && (!target || session.id === target.id))
        fail("Choose another trial employee.");
      if (op === "employee" || op === "deleteEmployee") {
        const result = await execute();
        revoke(target.id);
        if (op === "employee" && p.role === "disabled")
          await db.query(
            "update auth.trial_accounts set challenge=null,expires=null where id=$1",
            [target.id],
          );
        return result;
      }
      if (invite) {
        if (
          !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) ||
          email.length > 254 ||
          p.role === "disabled"
        )
          fail("Enter a valid email and active role.");
        if (
          await one(db, "select id from auth.trial_accounts where email=$1", [
            email,
          ])
        )
          fail("That employee already has an account.");
      } else if (target.role === "disabled") fail("Enable access first.");
      const code = random(),
        args = [id, digest(code), now() + 1800000];
      await db.transaction(async (tx) => {
        if (invite) {
          await tx.query("insert into auth.users(id) values ($1)", [id]);
          await tx.query("select parking('employee',$1::jsonb)", [
            JSON.stringify({
              id,
              name: p.name,
              role: p.role,
              version: 0,
              reason: p.reason,
            }),
          ]);
          await tx.query(
            "insert into auth.trial_accounts(id,challenge,expires,email) values ($1,$2,$3,$4)",
            [...args, email],
          );
        } else {
          await tx.query(
            "update auth.trial_accounts set secret=null,salt=null,challenge=$2,expires=$3 where id=$1",
            args,
          );
          await tx.query(
            "insert into events(employee,action,details) select $1,'employee',jsonb_build_object('before',to_jsonb(e),'input',jsonb_build_object('id',e.id,'name',e.name,'role',e.role,'reason','Password reset code issued')) from employees e where id=$2",
            [session.id, id],
          );
        }
      });
      revoke(invite ? id : target.id);
      attempts.delete(invite ? email : target.email);
      return { code, email: invite ? email : target.email };
    }
    const data = await execute();
    if (op === "read") {
      const accounts = (
        await db.query("select id,email from auth.trial_accounts")
      ).rows;
      data.localTeam = Object.fromEntries(
        accounts.map((x) => [x.id, actor.role === "admin" ? x.email : ""]),
      );
    }
    return data;
  };
};
