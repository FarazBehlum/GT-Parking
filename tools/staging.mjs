import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";

const config = parseEnv(readFileSync(".env.staging.local", "utf8"));
const url = config.NEXT_PUBLIC_SUPABASE_URL;
const key = config.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
if (
  config.NEXT_PUBLIC_DEMO !== "false" ||
  !url?.startsWith("https://") ||
  !key?.startsWith("sb_publishable_")
) {
  throw new Error("Check the staging settings in .env.staging.local");
}
const server = spawn(
  process.execPath,
  [
    "node_modules/next/dist/bin/next",
    "dev",
    "--webpack",
    "-H",
    "127.0.0.1",
    "-p",
    "3002",
  ],
  {
    stdio: "inherit",
    env: {
      ...process.env,
      NEXT_PUBLIC_DEMO: "false",
      NEXT_DIST_DIR: ".local-staging",
      NEXT_PUBLIC_SUPABASE_URL: url,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key,
    },
  },
);
server.on("exit", (code) => {
  process.exitCode = code ?? 1;
});
