// Private backup of the hosted staff database, with a restore test.
//   node tools/live-backup.mjs                  back up, then test the restore
//   node tools/live-backup.mjs verify <folder>  test an existing backup again
//   node tools/live-backup.mjs rehearse-rate <folder>
//   node tools/live-backup.mjs rehearse-site <folder>
//                                               try the custom daily rate on it
//   node tools/live-backup.mjs rehearse-receiver <folder>
//                                               try the payment receiver access on it
//   node tools/live-backup.mjs rehearse-booking <folder>
//                                               try the booking page access on it
// The hosted database is only read, in read-only statements. The restore
// test uses a disposable local Postgres. Passwords, sign-in tokens and MFA
// secrets are left out, so employees set those up again after a recovery.
import { execFileSync, spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { homedir, tmpdir, userInfo } from "node:os";
import { join } from "node:path";
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { gunzipSync, gzipSync } from "node:zlib";
import { parseEnv } from "node:util";
import assert from "node:assert/strict";

const home =
  process.env.GT_LIVE_BACKUPS || join(homedir(), "GT Parking Live Backups");
const tools =
  process.env.GT_PG_TOOLS ||
  join(homedir(), "AppData", "Local", "GT Parking", "pg-rehearsal");
assert(!/onedrive/i.test(home), "Keep live backups outside OneDrive");

const ours = "n.nspname in ('public','gt_internal','gt_links','gt_receiver','gt_booking')";
const notExtension = (oid, cls) =>
  `not exists(select from pg_depend d where d.objid=${oid} and d.classid='${cls}'::regclass and d.deptype='e')`;
const rowsOf = (t, minus = "") =>
  `(select coalesce(jsonb_agg(to_jsonb(row_copy)${minus}),'[]') from ${t} row_copy)`;
// Row fingerprints use the C collation and UTC so both servers agree.
const print = (schema, name) =>
  `(xpath('/row/h/text()',query_to_xml(format('select count(*)||'':''||coalesce(md5(string_agg(r,chr(10) order by r collate "C")),'''') as h from (select to_jsonb(row_copy)::text as r from %I.%I row_copy) q',${schema},${name}),false,true,'')))[1]::text`;
const prints = `(select jsonb_object_agg(n.nspname||'.'||c.relname, ${print("n.nspname", "c.relname")}) from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind in ('r','p') and ${ours})`;
// Supabase's query service stalls on one very large statement, so read in
// parts. Table fingerprints before and after prove nothing changed between.
const parts = [
  `'taken',now(),'server',version(),'timezone',current_setting('TimeZone'),
'extensions',(select jsonb_agg(jsonb_build_object('name',e.extname,'schema',n.nspname)) from pg_extension e join pg_namespace n on n.oid=e.extnamespace),
'unsupported',(select coalesce(jsonb_agg(c.relname),'[]') from pg_class c join pg_namespace n on n.oid=c.relnamespace where ${ours} and c.relkind in ('m','p','f') and ${notExtension("c.oid", "pg_class")}),
'types',(select coalesce(jsonb_agg(t.typname),'[]') from pg_type t join pg_namespace n on n.oid=t.typnamespace where ${ours} and t.typtype in ('e','d') and ${notExtension("t.oid", "pg_type")}),
'sequences',(select coalesce(jsonb_agg(jsonb_build_object('schema',schemaname,'name',sequencename,'type',data_type::text,'last',last_value)),'[]') from pg_sequences where schemaname in ('public','gt_internal','gt_links','gt_receiver','gt_booking')),
'prints',${prints}`,
  `'tables',(select jsonb_agg(jsonb_build_object('schema',n.nspname,'name',c.relname,'rls',c.relrowsecurity,'force',c.relforcerowsecurity,
   'columns',(select jsonb_agg(jsonb_build_object('name',a.attname,'type',format_type(a.atttypid,a.atttypmod),'required',a.attnotnull,'identity',a.attidentity,'generated',a.attgenerated,'default',pg_get_expr(ad.adbin,ad.adrelid)) order by a.attnum) from pg_attribute a left join pg_attrdef ad on ad.adrelid=a.attrelid and ad.adnum=a.attnum where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped),
   'data',query_to_xml(format('select coalesce(jsonb_agg(to_jsonb(row_copy)),''[]'')::text as d from %I.%I row_copy',n.nspname,c.relname),false,true,'')::text)) from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind='r' and ${ours})`,
  `'constraints',(select coalesce(jsonb_agg(jsonb_build_object('table',format('%I.%I',n.nspname,c.relname),'name',k.conname,'type',k.contype,'target',(select fn.nspname||'.'||f.relname from pg_class f join pg_namespace fn on fn.oid=f.relnamespace where f.oid=k.confrelid),'def',pg_get_constraintdef(k.oid))),'[]') from pg_constraint k join pg_class c on c.oid=k.conrelid join pg_namespace n on n.oid=c.relnamespace where ${ours} and k.contype in ('p','u','x','c','f')),
'indexes',(select coalesce(jsonb_agg(pg_get_indexdef(i.indexrelid)),'[]') from pg_index i join pg_class c on c.oid=i.indrelid join pg_namespace n on n.oid=c.relnamespace where ${ours} and not exists(select from pg_constraint k where k.conindid=i.indexrelid and k.contype in ('p','u','x'))),
'triggers',(select coalesce(jsonb_agg(pg_get_triggerdef(t.oid)),'[]') from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace where ${ours} and not t.tgisinternal),
'policies',(select coalesce(jsonb_agg(to_jsonb(p)),'[]') from pg_policies p where schemaname in ('public','gt_internal','gt_links','gt_receiver','gt_booking'))`,
  `'functions',(select coalesce(jsonb_agg(jsonb_build_object('id',p.oid::regprocedure::text,'schema',n.nspname,'def',pg_get_functiondef(p.oid))),'[]') from pg_proc p join pg_namespace n on n.oid=p.pronamespace where ${ours} and p.prokind in ('f','p') and ${notExtension("p.oid", "pg_proc")})`,
  `'views',(select coalesce(jsonb_agg(jsonb_build_object('name',format('%I.%I',n.nspname,c.relname),'options',array_to_string(c.reloptions,','),'def',pg_get_viewdef(c.oid)) order by c.relname),'[]') from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind='v' and ${ours} and ${notExtension("c.oid", "pg_class")}),
'grants',(select coalesce(jsonb_agg(g),'[]') from (
   select jsonb_build_object('on','table '||format('%I.%I',n.nspname,c.relname),'to',coalesce(r.rolname,'public'),'what',a.privilege_type) g from pg_class c join pg_namespace n on n.oid=c.relnamespace cross join aclexplode(c.relacl) a left join pg_roles r on r.oid=a.grantee where ${ours} and c.relkind in ('r','v')
   union all select jsonb_build_object('on','function '||format('%I.%I(%s)',n.nspname,p.proname,pg_get_function_identity_arguments(p.oid)),'to',coalesce(r.rolname,'public'),'what',a.privilege_type) from pg_proc p join pg_namespace n on n.oid=p.pronamespace cross join aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a left join pg_roles r on r.oid=a.grantee where ${ours} and ${notExtension("p.oid", "pg_proc")}
   union all select jsonb_build_object('on','schema '||quote_ident(n.nspname),'to',coalesce(r.rolname,'public'),'what',a.privilege_type) from pg_namespace n cross join aclexplode(n.nspacl) a left join pg_roles r on r.oid=a.grantee where ${ours}) z)`,
  // Payment receiver and booking page access. Roles come back without a password.
  `'columnGrants',(select coalesce(jsonb_agg(jsonb_build_object('on',format('%I.%I',n.nspname,c.relname),'column',t.attname,'to',coalesce(r.rolname,'public'),'what',a.privilege_type)),'[]') from pg_attribute t join pg_class c on c.oid=t.attrelid join pg_namespace n on n.oid=c.relnamespace cross join aclexplode(t.attacl) a left join pg_roles r on r.oid=a.grantee where ${ours} and not t.attisdropped),
'roles',(select coalesce(jsonb_agg(jsonb_build_object('name',rolname,'login',rolcanlogin,'limit',rolconnlimit,'config',to_jsonb(rolconfig)) order by rolname),'[]') from pg_roles where rolname in ('gt_receiver_owner','gt_payment_receiver','gt_booking_owner','gt_booking_web')),
'receiverOwner',(select pg_get_userbyid(nspowner) from pg_namespace where nspname='gt_receiver'),
'bookingOwner',(select pg_get_userbyid(nspowner) from pg_namespace where nspname='gt_booking')`,
  `'auth',jsonb_build_object(
   'users',${rowsOf("auth.users", "-'encrypted_password'-'confirmation_token'-'recovery_token'-'email_change_token_new'-'email_change_token_current'-'phone_change_token'-'reauthentication_token'")},
   'identities',${rowsOf("auth.identities")},
   'mfa',${rowsOf("auth.mfa_factors", "-'secret'-'web_authn_credential'-'last_webauthn_challenge_data'")})`,
];

const digest = (b) => createHash("sha256").update(b).digest("hex");

// --read-only makes Postgres reject any write. The CLI can hang, so stop its
// whole process tree after 25 seconds. It detects AI agents and then prints a
// different format, so --agent=no keeps scheduled and manual runs the same.
function read(ref, file) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      `npx --yes supabase@3.8.0 db query --read-only --remote=${ref} -o json --agent=no -f "${file}"`,
      { shell: true, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] },
    );
    let out = "",
      problem = "",
      late = false;
    child.stdout.setEncoding("utf8").on("data", (d) => (out += d));
    child.stderr.setEncoding("utf8").on("data", (d) => (problem += d));
    const timer = setTimeout(() => {
      late = true;
      if (process.platform === "win32")
        execFileSync("taskkill", ["/pid", String(child.pid), "/t", "/f"], {
          stdio: "ignore",
        });
      else child.kill();
    }, 25000);
    child.on("error", reject);
    child.on("close", (code) => {
      clearTimeout(timer);
      if (late) reject(Error("timeout"));
      else if (code)
        reject(Error(problem.replaceAll(ref, "<live>").slice(-600)));
      else resolve(out);
    });
  });
}

async function backup() {
  const url = parseEnv(
    readFileSync(".env.staging.local", "utf8"),
  ).NEXT_PUBLIC_SUPABASE_URL;
  const ref = /^https:\/\/([a-z0-9]{20})\.supabase\.co\/?$/.exec(url)?.[1];
  assert(ref, "Check the hosted project in .env.staging.local");
  const work = mkdtempSync(join(tmpdir(), "gt-backup-"));
  const fetchPart = async (entries, name) => {
    const file = join(work, name + ".sql");
    writeFileSync(
      file,
      "select jsonb_build_object(" + entries + ")::text as backup",
    );
    for (let attempt = 1; ; attempt++)
      try {
        const out = await read(ref, file);
        return JSON.parse(
          JSON.parse(out.slice(out.indexOf("[")))[0].backup,
        );
      } catch (error) {
        if (error.message !== "timeout" || attempt === 2) throw error;
        console.log("Part " + name + " did not answer. Trying once more.");
      }
  };
  let b;
  try {
    b = await fetchPart(parts[0], "0");
    for (let i = 1; i < parts.length; i++)
      Object.assign(b, await fetchPart(parts[i], String(i)));
    const after = await fetchPart("'prints'," + prints, "after");
    assert.deepEqual(
      after.prints,
      b.prints,
      "Records changed during the backup. Run it again.",
    );
  } finally {
    rmSync(work, { recursive: true, maxRetries: 5, retryDelay: 300 });
  }
  const text = JSON.stringify(b);
  assert.equal(b.timezone, "UTC");
  assert.deepEqual(
    [b.unsupported, b.types],
    [[], []],
    "New object types need support here",
  );
  const folder = join(home, b.taken.slice(0, 19).replace(/:/g, "-") + "Z");
  assert(!existsSync(folder), "This backup already exists");
  if (!existsSync(home)) {
    mkdirSync(home, { recursive: true });
    if (process.platform === "win32")
      execFileSync(
        "icacls",
        [
          home,
          "/inheritance:r",
          "/grant:r",
          userInfo().username + ":(OI)(CI)F",
          "*S-1-5-18:(OI)(CI)F",
        ],
        { stdio: "ignore" },
      );
  }
  mkdirSync(folder);
  const packed = gzipSync(text);
  writeFileSync(join(folder, "backup.json.gz"), packed, { flag: "wx" });
  writeFileSync(join(folder, "sha256.txt"), digest(packed) + "\n", {
    flag: "wx",
  });
  console.log(
    "Saved " + folder + " (" + Math.ceil(packed.length / 1024) + " KB)",
  );
  return folder;
}

const unxml = (s) =>
  s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) =>
      String.fromCodePoint(parseInt(h, 16)),
    )
    .replace(/&amp;/g, "&");
const q = (s) => '"' + s.replace(/"/g, '""') + '"';

async function verify(folder) {
  const packed = readFileSync(join(folder, "backup.json.gz"));
  assert.equal(
    digest(packed),
    readFileSync(join(folder, "sha256.txt"), "utf8").trim(),
    "The backup file changed",
  );
  const b = JSON.parse(gunzipSync(packed));
  const rehearsal = await restore(b, action);
  // A backup taken after the change must restore the new access too.
  if (!rehearsal) return;
  await restore(rehearsal.next, action.replace("rehearse-", "after-"));
  for (const [name, sql] of Object.entries(rehearsal.approved))
    writeFileSync(join(folder, name), sql);
  console.log("Saved the rehearsed install and undo scripts beside the backup");
}

async function restore(b, action) {
  let next, approved;
  const { Client, Pool } = createRequire(join(tools, "package.json"))("pg");
  const { certificates, limitedAdministrator } = await import(
    "../tests/local-cluster.mjs"
  );
  const bin = join(
    tools,
    "node_modules/@embedded-postgres/windows-x64/native/bin",
  );
  const work = mkdtempSync(join(tmpdir(), "gt-restore-"));
  const data = join(work, "data");
  const password = randomBytes(24).toString("hex");
  const port = 55674;
  const run = (cmd, ...args) =>
    execFileSync(join(bin, cmd + ".exe"), args, {
      stdio: "ignore",
      windowsHide: true,
    });
  let client, started;
  try {
    writeFileSync(join(work, "pw"), password);
    run(
      "initdb",
      "-D",
      data,
      "-U",
      "cluster_admin",
      "-A",
      "scram-sha-256",
      "--pwfile=" + join(work, "pw"),
      "--locale=C",
      "-E",
      "UTF8",
      "--no-sync",
    );
    const tls = certificates(work);
    appendFileSync(join(data, "postgresql.conf"), tls.settings);
    run(
      "pg_ctl",
      "-D",
      data,
      "-o",
      `-p ${port} -h 127.0.0.1`,
      "-l",
      join(work, "log"),
      "-w",
      "start",
    );
    started = true;
    // Restore with the hosted administrator's rights, not as a superuser.
    const superuser = new Client({
      host: "127.0.0.1",
      port,
      user: "cluster_admin",
      password,
      database: "postgres",
    });
    await superuser.connect();
    await limitedAdministrator(superuser, password);
    await superuser.end();
    client = new Client({
      host: "127.0.0.1",
      port,
      user: "postgres",
      password,
      database: "postgres",
    });
    await client.connect();
    const go = (sql, args) => client.query(sql, args);
    await go(
      "set timezone='UTC'; set check_function_bodies=off; create schema gt_internal; create schema gt_links; create schema auth; create schema extensions;",
    );
    for (const role of ["anon", "authenticated", "service_role"])
      await go("create role " + role);
    await go("grant anon, authenticated, service_role to postgres");
    const roles = b.roles || [];
    for (const r of roles) {
      await go(
        `create role ${q(r.name)} ${r.login ? "login" : "nologin"} noinherit connection limit ${r.limit}`,
      );
      for (const setting of r.config || []) {
        const [, name, value] = /^(\w+)=(.*)$/s.exec(setting);
        await go(
          `alter role ${q(r.name)} set ${name} = ${name === "search_path" ? value.replaceAll('"', "'") : client.escapeLiteral(value)}`,
        );
      }
    }
    // Schemas that belong to a limited owner role.
    const owned = [
      ["gt_receiver", b.receiverOwner],
      ["gt_booking", b.bookingOwner],
    ].filter(([, owner]) => owner);
    for (const [schema, owner] of owned) {
      await go("create schema " + schema);
      await go(
        `grant ${q(owner)} to current_user with inherit false, set true`,
      );
    }
    // Stand-ins for the parts of Supabase Auth that the app refers to.
    await go(
      "create table auth.users(id uuid primary key); create table auth.sessions(id uuid primary key);",
    );
    await go(
      "insert into auth.users select (x->>'id')::uuid from jsonb_array_elements($1::jsonb) x",
      [JSON.stringify(b.auth.users)],
    );
    for (const e of b.extensions.filter((e) =>
      ["btree_gist", "pgcrypto"].includes(e.name),
    ))
      await go(`create extension ${q(e.name)} schema ${q(e.schema)}`);
    await go("set search_path=public,extensions");
    for (const s of b.sequences)
      await go(`create sequence ${q(s.schema)}.${q(s.name)} as ${s.type}`);
    for (const t of b.tables) {
      const name = q(t.schema) + "." + q(t.name);
      const columns = t.columns.map((c) => {
        const value = c.generated
          ? ` generated always as (${c.default}) stored`
          : c.identity
            ? ` generated ${c.identity === "a" ? "always" : "by default"} as identity`
            : c.default
              ? " default " + c.default
              : "";
        return (
          q(c.name) + " " + c.type + value + (c.required ? " not null" : "")
        );
      });
      // Identity columns create their own sequence.
      for (const c of t.columns.filter((c) => c.identity))
        await go(
          `drop sequence if exists ${q(t.schema)}.${q(t.name + "_" + c.name + "_seq")}`,
        );
      await go(`create table ${name}(${columns.join(",")})`);
      const rows = unxml(/<d>([\s\S]*)<\/d>/.exec(t.data)[1]);
      const cols = t.columns
        .filter((c) => !c.generated)
        .map((c) => q(c.name))
        .join(",");
      await go(
        `insert into ${name}(${cols}) overriding system value select ${cols} from jsonb_populate_recordset(null::${name},$1::jsonb)`,
        [rows],
      );
      if (t.rls) await go(`alter table ${name} enable row level security`);
      if (t.force) await go(`alter table ${name} force row level security`);
    }
    for (const s of b.sequences)
      if (s.last !== null)
        await go("select setval($1::regclass,$2)", [
          q(s.schema) + "." + q(s.name),
          s.last,
        ]);
    for (const f of b.functions) await go(f.def);
    const skipped = [];
    const views = b.views;
    const order = "pucxf";
    for (const k of b.constraints.sort(
      (x, y) => order.indexOf(x.type) - order.indexOf(y.type),
    )) {
      if (k.target?.startsWith("auth.") && k.target !== "auth.users")
        skipped.push(k.name);
      else
        await go(`alter table ${k.table} add constraint ${q(k.name)} ${k.def}`);
    }
    for (const v of views)
      await go(
        `create view ${v.name}${v.options ? ` with (${v.options})` : ""} as ${v.def}`,
      );
    for (const sql of [...b.indexes, ...b.triggers]) await go(sql);
    for (const p of b.policies)
      await go(
        `create policy ${q(p.policyname)} on ${q(p.schemaname)}.${q(p.tablename)} as ${p.permissive} for ${p.cmd} to ${String(p.roles).replace(/[{}[\]"]/g, "")}${p.qual ? ` using (${p.qual})` : ""}${p.with_check ? ` with check (${p.with_check})` : ""}`,
      );
    for (const f of b.functions)
      await go(`revoke all on function ${f.id} from public`);
    const known = ["public", "anon", "authenticated", "service_role"].concat(
      roles.map((r) => r.name),
    );
    for (const g of b.grants.filter((g) => known.includes(g.to)))
      await go(`grant ${g.what} on ${g.on} to ${g.to}`);
    for (const g of (b.columnGrants || []).filter((g) => known.includes(g.to)))
      await go(`grant ${g.what}(${q(g.column)}) on ${g.on} to ${g.to}`);
    // Their functions must keep running as that owner.
    for (const [schema, name] of owned) {
      const owner = q(name);
      await go(`grant usage, create on schema ${schema} to ${owner}`);
      for (const f of b.functions.filter((f) => f.schema === schema))
        await go(`alter function ${f.id} owner to ${owner}`);
      for (const t of b.tables.filter((t) => t.schema === schema))
        await go(`alter table ${schema}.${q(t.name)} owner to ${owner}`);
      await go(`alter schema ${schema} owner to ${owner}`);
    }
    // Every row of every table must match the fingerprint taken on the live side.
    const restored = (await go(`select ${prints} as p`)).rows[0].p;
    assert.deepEqual(restored, b.prints);
    const defs = (
      await go(
        `select jsonb_object_agg(p.oid::regprocedure::text,pg_get_functiondef(p.oid)) as f from pg_proc p join pg_namespace n on n.oid=p.pronamespace where ${ours} and ${notExtension("p.oid", "pg_proc")}`,
      )
    ).rows[0].f;
    assert.deepEqual(
      defs,
      Object.fromEntries(b.functions.map((f) => [f.id, f.def])),
    );
    for (const v of views)
      assert.equal(
        (await go("select pg_get_viewdef($1::regclass) as d", [v.name])).rows[0]
          .d,
        v.def,
      );
    if (!b.functions.some((f) => f.id === "gt_links.document(text)")) {
      const warning = "Shared document function missing. Take a fresh backup before release.";
      if (action !== "verify") throw Error(warning);
      console.warn(warning);
    }
    if (action === "rehearse") {
      const { ip, directory } = (await go(
        "select host(inet_server_addr()) ip, current_setting('data_directory') directory",
      )).rows[0];
      assert.equal(ip, "127.0.0.1");
      assert.equal(directory.replaceAll("\\", "/"), data.replaceAll("\\", "/"));
      await go("begin; set local check_function_bodies=on");
      try {
        for (const file of [
          "20261222001007_online_reservation_checkout",
          "20261222210000_online_payment_review_fixes",
          "20261222220000_online_booking_without_weekly",
          "20261222230100_rotate_expired_booking_links",
          "20261222230200_online_refund_review",
          "20261222230500_unreported_online_payments",
        ]) {
          await go(readFileSync(join("supabase/migrations", file + ".sql"), "utf8"));
        }
        const after = (await go(`select ${prints} as p`)).rows[0].p;
        for (const [table, fingerprint] of Object.entries(b.prints))
          assert.equal(after[table], fingerprint, table + " changed");
        for (const role of ["anon", "authenticated", "service_role"]) {
          for (const schema of ["public", "gt_internal"]) {
            const result = await go(
              "select has_function_privilege($1::name,$2::text,'execute') allowed",
              [role, schema + ".online_booking(text,jsonb)"],
            );
            assert.equal(result.rows[0].allowed, role === "service_role");
          }
        }
        await go(`with actor as (
          insert into auth.users(id) values(gen_random_uuid()) returning id
        ) insert into public.employees(id,name,role)
          select id,'Online reservations','disabled' from actor`);
      } finally {
        await go("rollback");
      }
      assert.deepEqual((await go(`select ${prints} as p`)).rows[0].p, b.prints);
      console.log("Six booking migrations, permissions and disabled employee passed locally. Rollback verified.");
    }
    if (/^(rehearse|after)-(receiver|booking)$/.test(action)) {
      const { rehearse, checkRestored } = await import(
        "./" + action.split("-")[1] + "-rehearsal.mjs"
      );
      const tools_ = { go, client, Pool, port, ca: tls.ca, data, prints, ours };
      if (action.startsWith("after-")) await checkRestored(tools_, b);
      else {
        approved = await rehearse(tools_, b);
        next = { ...b };
        for (const part of parts.slice(0, -1))
          Object.assign(
            next,
            (await go(`select jsonb_build_object(${part}) as p`)).rows[0].p,
          );
      }
    }
    if (action === "rehearse-rate") {
      await rehearseRate(go, data, b);
      console.log(
        "Custom daily rate rehearsal passed locally. Rollback verified.",
      );
    }
    if (action === "rehearse-site") {
      await rehearseSite(go, data, b, folder);
      console.log(
        "Third-party site rehearsal passed locally. Rollback verified.",
      );
    }
    const count = (t) => Number(b.prints["public." + t].split(":")[0]);
    console.log(
      `Restore test passed: ${b.tables.length} tables, ${b.functions.length} functions, ${b.constraints.length - skipped.length} rules, ${b.triggers.length} triggers`,
    );
    console.log(
      ["customers", "rentals", "payments", "events", "spaces"]
        .map((t) => count(t) + " " + t)
        .join(", ") + ". Every row matched.",
    );
    if (skipped.length)
      console.log(
        "Not rebuilt locally (needs Supabase sign-in tables): " +
          skipped.join(", "),
      );
  } finally {
    await client?.end().catch(() => {});
    if (started) run("pg_ctl", "-D", data, "-m", "fast", "-w", "stop");
    rmSync(work, {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 300,
    });
  }
  return next && { next, approved };
}

// Applies the custom daily rate to the disposable restore, then books with it
// as an existing admin. Everything rolls back.
async function rehearseRate(go, data, b) {
  const at = (
    await go(
      "select host(inet_server_addr()) ip, current_setting('data_directory') directory",
    )
  ).rows[0];
  assert.equal(at.ip, "127.0.0.1");
  assert.equal(at.directory.replaceAll("\\", "/"), data.replaceAll("\\", "/"));
  const state = async () =>
    (
      await go(
        `select ${prints} as prints,(select jsonb_object_agg(p.oid::regprocedure::text,jsonb_build_object('def',pg_get_functiondef(p.oid),'acl',p.proacl::text,'owner',p.proowner)) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where ${ours} and ${notExtension("p.oid", "pg_proc")}) as functions`,
      )
    ).rows[0];
  const before = await state();
  await go("begin");
  try {
    const sql = readFileSync(
      "supabase/migrations/20261223200000_custom_daily_rate.sql",
      "utf8",
    );
    await go(sql);
    const after = await state();
    assert.deepEqual(after.prints, b.prints, "Existing records changed");
    const target = "gt_internal.parking_before_discounts(text,jsonb)";
    const { def, ...access } = after.functions[target];
    const { def: old, ...oldAccess } = before.functions[target];
    assert.notEqual(def, old);
    assert.deepEqual(access, oldAccess, "Function access changed");
    assert.deepEqual(
      { ...after.functions, [target]: 0 },
      { ...before.functions, [target]: 0 },
      "Another function changed",
    );
    await go(sql);
    assert.deepEqual(await state(), after, "Replaying changed something");

    // Local stand-ins for a signed-in admin.
    await go(`alter table auth.sessions add user_id uuid, add created_at timestamptz default now(), add aal text, add not_after timestamptz;
      create function auth.uid() returns uuid language sql as $$ select current_setting('gt.actor')::uuid $$;
      create function auth.jwt() returns jsonb language sql as $$ select current_setting('gt.jwt')::jsonb $$;
      select set_config('gt.actor',(select id::text from public.employees where role='admin' order by id limit 1),true);
      select set_config('gt.jwt',jsonb_build_object('session_id',current_setting('gt.actor'),'aal','aal2')::text,true);
      insert into auth.sessions(id,user_id,aal) values(auth.uid(),auth.uid(),'aal2');
      select public.employee_session('start')`);
    const call = async (op, p) =>
      (
        await go("select public.parking($1,$2::jsonb) v", [
          op,
          JSON.stringify(p),
        ])
      ).rows[0].v;
    const { space, today, end } = (
      await go(`select (select min(id) from public.spaces s where blocked is null and not exists(select from public.rentals where space=s.id and state in ('active','reserved'))) space,
        (now() at time zone 'America/New_York')::date::text today,
        ((now() at time zone 'America/New_York')::date+3)::text as end`)
    ).rows[0];
    assert(space, "No free space for the rehearsal booking");
    const booking = (extra) => ({
      name: "Rehearsal only",
      space,
      arrivalDate: today,
      departureDate: end,
      terms: "advance",
      ratePlan: "standard",
      ...extra,
    });
    const check = async (extra, rate) => {
      await go("savepoint booking");
      const { rental } = await call("reserve", booking(extra));
      const r = (
        await go(
          "select daily_rate,billed_days,price from public.rentals where id=$1",
          [rental],
        )
      ).rows[0];
      assert.deepEqual(
        [+r.daily_rate, r.billed_days, +r.price],
        [rate, 3, extra.price],
      );
      await go("rollback to booking");
    };
    await check({ dailyRate: "45.55", price: 136.65 }, 45.55);
    await check({ price: 90 }, 30);
    await go("savepoint refused");
    await assert.rejects(
      call("reserve", booking({ dailyRate: "45", price: 90 })),
      /Review the total/,
    );
    await go("rollback to refused");
  } finally {
    await go("rollback");
  }
  assert.deepEqual(await state(), before);
}

// Adds the third-party site payment method to the disposable restore, records
// and closes one, then writes a live script that stops if anything differs.
async function rehearseSite(go, data, b, folder) {
  const at = (
    await go(
      "select host(inet_server_addr()) ip, current_setting('data_directory') directory",
    )
  ).rows[0];
  assert.equal(at.ip, "127.0.0.1");
  assert.equal(at.directory.replaceAll("\\", "/"), data.replaceAll("\\", "/"));
  const target = "gt_internal.parking_before_discounts(text,jsonb)";
  const state = async () =>
    (
      await go(
        `select ${prints} as prints,(select jsonb_object_agg(p.oid::regprocedure::text,jsonb_build_object('def',pg_get_functiondef(p.oid),'acl',p.proacl::text,'owner',p.proowner)) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where ${ours} and ${notExtension("p.oid", "pg_proc")}) as functions,
        md5(pg_get_functiondef('${target}'::regprocedure)) as hash,
        (select pg_get_constraintdef(oid) from pg_constraint where conname='payments_method_check') as rule`,
      )
    ).rows[0];
  const before = await state();
  const migration = (name) =>
    readFileSync("supabase/migrations/" + name + ".sql", "utf8");
  const sql = migration("20261224200000_third_party_site");
  let after;
  await go("begin");
  try {
    await go(sql);
    after = await state();
    assert.deepEqual(after.prints, b.prints, "Existing records changed");
    const { def, ...access } = after.functions[target];
    const { def: old, ...oldAccess } = before.functions[target];
    assert.notEqual(def, old);
    assert.deepEqual(access, oldAccess, "Function access changed");
    assert.deepEqual(
      { ...after.functions, [target]: 0 },
      { ...before.functions, [target]: 0 },
      "Another function changed",
    );
    await go(sql);
    assert.deepEqual(await state(), after, "Replaying changed something");

    // Local stand-ins for a signed-in admin.
    await go(`alter table auth.sessions add user_id uuid, add created_at timestamptz default now(), add aal text, add not_after timestamptz;
      create function auth.uid() returns uuid language sql as $$ select current_setting('gt.actor')::uuid $$;
      create function auth.jwt() returns jsonb language sql as $$ select current_setting('gt.jwt')::jsonb $$;
      select set_config('gt.actor',(select id::text from public.employees where role='admin' order by id limit 1),true);
      select set_config('gt.jwt',jsonb_build_object('session_id',current_setting('gt.actor'),'aal','aal2')::text,true);
      insert into auth.sessions(id,user_id,aal) values(auth.uid(),auth.uid(),'aal2');
      select public.employee_session('start')`);
    const call = async (op, p) =>
      (
        await go("select public.parking($1,$2::jsonb) v", [
          op,
          JSON.stringify(p),
        ])
      ).rows[0].v;
    // Nearly every space has a stay or reservation, so book two years ahead.
    const { space, today, start, end } = (
      await go(`select (select min(id) from public.spaces s where blocked is null and not exists(select from public.rentals where space=s.id and state in ('active','reserved') and (departure is null or departure>now()+interval '729 days'))) space,
        (now() at time zone 'America/New_York')::date::text today,
        ((now() at time zone 'America/New_York')::date+730)::text start,
        ((now() at time zone 'America/New_York')::date+733)::text as end`)
    ).rows[0];
    assert(space, "No free space for the rehearsal booking");
    const { rental } = await call("reserve", {
      name: "Rehearsal only",
      space,
      arrivalDate: start,
      departureDate: end,
      terms: "advance",
      ratePlan: "standard",
      price: 90,
    });
    const count = async () =>
      (
        await go(
          `select coalesce(max(id),0)::int "lastReceipt",
            coalesce(sum(amount) filter(where method='Cash'),0)::float "Cash",
            coalesce(sum(amount) filter(where method='Zelle'),0)::float "Zelle",
            coalesce(sum(amount) filter(where method='Wire transfer'),0)::float "Wire transfer",
            coalesce(sum(amount) filter(where method='Square'),0)::float "Square"
          from public.payments where method<>'Third-party site'
            and (created at time zone 'America/New_York')::date=$1::date`,
          [today],
        )
      ).rows[0];
    const pay = (method, amount) =>
      call("payment", { rental, method, amount, advance: "no" });
    await pay("Cash", 10);
    const counted = await count();
    await pay("Third-party site", 80);
    assert.deepEqual(await count(), counted);
    await call("closeDay", { day: today, ...counted });
    const close = (
      await go(
        "select expected,last_receipt from public.daily_closes order by id desc limit 1",
      )
    ).rows[0];
    assert.equal(+close.expected.Cash, counted.Cash);
    assert.equal(close.last_receipt, counted.lastReceipt);
    assert(!("Third-party site" in close.expected));
    // The waiting block-space change must still apply afterwards.
    await go(migration("20261224060000_block_open_space"));
  } finally {
    await go("rollback");
  }
  assert.deepEqual(await state(), before);

  const guard = (hash, rule, message) => `do $guard$ begin
  if md5(pg_get_functiondef('${target}'::regprocedure))<>'${hash}'
    or (select pg_get_constraintdef(oid) from pg_constraint where conname='payments_method_check') is distinct from $rule$${rule}$rule$
  then raise exception '${message}'; end if;
end $guard$;\n`;
  const live =
    "begin;\nset local lock_timeout='5s';\nset local statement_timeout='30s';\n" +
    guard(before.hash, before.rule, "Live rules differ from the backup") +
    sql +
    "\n" +
    guard(after.hash, after.rule, "Result differs from the rehearsal") +
    "commit;\n";
  // The same guarded script must work on the restore, exactly as on the live side.
  await go(live);
  const { prints: rows, functions } = await state();
  assert.deepEqual(rows, b.prints);
  assert.deepEqual(functions, after.functions);
  await assert.rejects(go(live), /Live rules differ/);
  await go("rollback");
  writeFileSync(join(folder, "third-party-site.sql"), live);
  // The wider method list stays: site receipts may already exist.
  writeFileSync(
    join(folder, "third-party-site-undo.sql"),
    before.functions[target].def + ";\n",
  );
}

const [action, folder] = process.argv.slice(2);
if (action === undefined) await verify(await backup());
else {
  assert(["verify", "rehearse", "rehearse-rate", "rehearse-site", "rehearse-receiver", "rehearse-booking"].includes(action) && folder && process.argv.length === 4,
    "Use verify, rehearse, rehearse-rate, rehearse-site, rehearse-receiver or rehearse-booking with a <folder>");
  await verify(folder);
}
