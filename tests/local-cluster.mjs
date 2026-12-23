// Helpers for disposable local Postgres clusters. Never used with a hosted database.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// Supabase's "postgres" can create roles and bypass row security but is not a
// superuser. Tests run as this stand-in, so a script needing more rights fails here.
export async function limitedAdministrator(superuser, password) {
  await superuser.query(`
    create role postgres login createrole createdb replication bypassrls password '${password}';
    alter database postgres owner to postgres;
    grant pg_monitor, pg_read_all_data, pg_signal_backend to postgres with admin option;`);
}

// A private authority and a certificate for 127.0.0.1, plus an unrelated authority.
export function certificates(dir) {
  const openssl =
    [
      "C:/Program Files/Git/usr/bin/openssl.exe",
      "C:/Program Files/Git/mingw64/bin/openssl.exe",
    ].find(existsSync) || "openssl";
  const run = (...args) =>
    execFileSync(openssl, args, {
      cwd: dir,
      stdio: "ignore",
      windowsHide: true,
    });
  writeFileSync(
    join(dir, "ssl.cnf"),
    "[req]\ndistinguished_name=dn\n[dn]\n[ca]\nbasicConstraints=critical,CA:TRUE\nkeyUsage=keyCertSign\n[leaf]\nsubjectAltName=IP:127.0.0.1\n",
  );
  for (const name of ["ca", "other"])
    run(
      "req",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-days",
      "2",
      "-subj",
      "/CN=GT test " + name,
      "-config",
      "ssl.cnf",
      "-extensions",
      "ca",
      "-keyout",
      name + ".key",
      "-out",
      name + ".crt",
    );
  run(
    "req",
    "-newkey",
    "rsa:2048",
    "-nodes",
    "-subj",
    "/CN=127.0.0.1",
    "-config",
    "ssl.cnf",
    "-keyout",
    "server.key",
    "-out",
    "server.csr",
  );
  run(
    "x509",
    "-req",
    "-in",
    "server.csr",
    "-CA",
    "ca.crt",
    "-CAkey",
    "ca.key",
    "-CAcreateserial",
    "-days",
    "2",
    "-extfile",
    "ssl.cnf",
    "-extensions",
    "leaf",
    "-out",
    "server.crt",
  );
  const path = (name) => join(dir, name).replaceAll("\\", "/");
  return {
    settings: `ssl=on\nssl_cert_file='${path("server.crt")}'\nssl_key_file='${path("server.key")}'\n`,
    ca: readFileSync(join(dir, "ca.crt"), "utf8"),
    otherCa: readFileSync(join(dir, "other.crt"), "utf8"),
  };
}
