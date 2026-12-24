import {
  bookingRequest,
  liveHealth,
  settings,
  sandboxNotification,
} from "./service";
export const runtime = "nodejs";

function isNotificationUrl(request: Request) {
  const query = new URL(request.url).search;
  return query === "?webhook" || query === "?webhook=";
}

function reachable() {
  return Response.json(
    { status: "reachable" },
    { headers: { "Cache-Control": "no-store" } },
  );
}

// Square assigns the signature key after the notification URL is registered.
// GET (including Next's automatic HEAD) checks reachability only.
export function GET(request: Request) {
  // For the server's own health check. The public proxy refuses this address.
  if (
    new URL(request.url).searchParams.has("health") &&
    settings()?.sandbox === false
  )
    return liveHealth();
  return isNotificationUrl(request)
    ? reachable()
    : new Response(null, { status: 405, headers: { Allow: "POST" } });
}

// A proxy may forward an empty POST as a stream with no Content-Length.
// Bound the bytes read even when the sender omits that header.
async function emptyProbe(request: Request) {
  if (Number(request.headers.get("content-length")) > 32) return false;
  if (!request.body) return true;
  const reader = request.body.getReader();
  let text = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) return text.trim() === "" || text.trim() === "{}";
    if (text.length + value.byteLength > 32) {
      await reader.cancel();
      return false;
    }
    text += String.fromCharCode(...value);
  }
}

export async function POST(request: Request) {
  const config = settings();
  if (config) return bookingRequest(request, config);

  // Only an empty, unsigned setup probe can succeed before configuration.
  // Never acknowledge a payment notification that we can't verify and post.
  if (
    isNotificationUrl(request) &&
    !request.headers.has("x-square-hmacsha256-signature") &&
    (await emptyProbe(request))
  )
    return reachable();
  if (
    isNotificationUrl(request) &&
    request.headers.has("x-square-hmacsha256-signature") &&
    process.env.GT_BOOKING_MODE === "sandbox-verify"
  )
    return sandboxNotification(request);
  return Response.json(
    { error: "Online checkout is not open." },
    { status: 503, headers: { "Cache-Control": "no-store" } },
  );
}
