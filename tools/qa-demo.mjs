import { spawn } from "node:child_process";
const server = spawn(process.execPath, [
  "node_modules/next/dist/bin/next", "dev", "--webpack",
  "-H", "127.0.0.1", "-p", "3197",
], {
  stdio: "inherit",
  env: {
    ...process.env,
    NEXT_DIST_DIR: ".next",
    NEXT_PUBLIC_LOCAL_TRIAL: "false",
    NEXT_PUBLIC_DEMO: "true",
    NEXT_PUBLIC_SUPABASE_URL: "",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "",
    GT_FICTIONAL_QA: "1",
  },
});
server.on("exit", (code) => { process.exitCode = code ?? 1; });
