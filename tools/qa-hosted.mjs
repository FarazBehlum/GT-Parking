// Hosted-mode test server for tests/session.mjs. It points at a Supabase
// address that does not exist; the browser test answers those requests itself
// and reads lot data from the fictional demo on port 3197. No real project,
// account or key is involved.
import { spawn } from "node:child_process";
const server = spawn(
  process.execPath,
  [
    "node_modules/next/dist/bin/next",
    "dev",
    "--webpack",
    "-H",
    "127.0.0.1",
    "-p",
    "3198",
  ],
  {
    stdio: "inherit",
    env: {
      ...process.env,
      NEXT_DIST_DIR: ".next-hosted-qa",
      NEXT_PUBLIC_LOCAL_TRIAL: "false",
      NEXT_PUBLIC_DEMO: "false",
      NEXT_PUBLIC_SUPABASE_URL: "https://hosted-qa.supabase.invalid",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_hosted_qa",
    },
  },
);
server.on("exit", (code) => {
  process.exitCode = code ?? 1;
});
