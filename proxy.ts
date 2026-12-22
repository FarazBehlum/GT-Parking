import { NextRequest, NextResponse } from "next/server";

export function proxy(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.delete("content-security-policy");
  headers.delete("x-nonce");
  if (process.env.NODE_ENV !== "production")
    return NextResponse.next({ request: { headers } });
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const endpoint = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const origin = endpoint?.startsWith("https://")
    ? new URL(endpoint).origin
    : "";
  // Only the dedicated Sandbox trial may embed Square's wallet SDK.
  const wallet =
    request.nextUrl.pathname === "/book/test" &&
    process.env.GT_BOOKING_MODE === "sandbox-verify";
  const sdk = wallet ? " https://sandbox.web.squarecdn.com" : "";
  const policy = [
    "default-src 'self'",
    "script-src 'self' 'nonce-" + nonce + "' 'strict-dynamic'" + sdk,
    "style-src 'self' 'unsafe-inline'" + sdk,
    "connect-src 'self' " +
      (wallet
        ? "https://pci-connect.squareupsandbox.com https://connect.squareupsandbox.com https://o160250.ingest.sentry.io" +
          sdk
        : origin),
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "frame-src 'self' blob:" + sdk,
    "object-src 'none'",
    "frame-ancestors 'none'",
    "base-uri 'none'",
    "form-action 'self'",
  ].join("; ");
  headers.set("Content-Security-Policy", policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", policy);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
