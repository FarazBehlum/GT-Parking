// Refuse to launch a writing browser suite against a normal desk session.
export const fictionalUrl = "http://127.0.0.1:3197";
const response = await fetch(fictionalUrl + "/api/demo", {
  redirect: "error",
  signal: AbortSignal.timeout(90000),
}).catch(() => null);
if (!response?.ok || (await response.text()) !== "gt-fictional-qa")
  throw Error("Start a disposable fictional server with npm run qa:demo first.");
