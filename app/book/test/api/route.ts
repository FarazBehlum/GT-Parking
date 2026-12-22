import { request as localRequest } from "node:http";
import { homedir } from "node:os";
import { join } from "node:path";
export const runtime = "nodejs";
export async function POST(req: Request) {
  if (
    process.env.GT_BOOKING_MODE !== "sandbox-verify" ||
    !process.env.GT_BOOKING_ORIGIN ||
    req.headers.get("origin") !== process.env.GT_BOOKING_ORIGIN ||
    !req.headers.get("content-type")?.startsWith("application/json")
  )
    return new Response(null, { status: 403 });
  if (Number(req.headers.get("content-length")) > 4096)
    return new Response(null, { status: 413 });
  const data = await req.text();
  if (Buffer.byteLength(data) > 4096)
    return new Response(null, { status: 413 });
  const headers = {
    "Content-Type": "application/json",
    "Cache-Control": "private, no-store",
  };
  return new Promise<Response>((resolve) => {
    const unavailable = () =>
      resolve(
        Response.json(
          {
            error:
              "The temporary Sandbox is unavailable. No real payment was taken.",
          },
          { status: 503, headers },
        ),
      );
    const outgoing = localRequest(
      {
        socketPath: join(
          homedir(),
          ".config",
          "gt-parking",
          "wallet-test.sock",
        ),
        path: "/",
        method: "POST",
        headers,
        signal: AbortSignal.timeout(24000),
      },
      (incoming) => {
        let raw = "";
        incoming.setEncoding("utf8");
        incoming.on("data", (chunk) => (raw += chunk));
        incoming.once("error", unavailable);
        incoming.once("end", () =>
          resolve(
            new Response(raw, { status: incoming.statusCode || 503, headers }),
          ),
        );
      },
    );
    outgoing.once("error", unavailable);
    outgoing.end(data);
  });
}
