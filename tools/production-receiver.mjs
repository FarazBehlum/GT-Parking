// Closed rehearsal only. Never acknowledge an event before durable processing.
import { createServer } from "node:http";
import { createHmac, timingSafeEqual } from "node:crypto";

const route = "/book/api?webhook";
const url = "https://book.gttruckparking.com" + route;
const limit = 131072;
const validId = (value) =>
  typeof value === "string" && /^[\w-]{1,128}$/.test(value);

export function receiver({ signingKey, merchant, location, reconcile }) {
  if (
    typeof signingKey !== "string" ||
    !signingKey.trim() ||
    !validId(merchant) ||
    !validId(location)
  )
    throw Error("Missing receiver configuration");

  return createServer(
    { requestTimeout: 10000, headersTimeout: 5000 },
    async (req, res) => {
      function finish(status) {
        res.writeHead(status, {
          "Cache-Control": "no-store",
          Connection: "close",
        });
        res.end();
      }

      if (req.url !== route) return finish(404);
      if (req.method !== "POST") return finish(405);
      if (Number(req.headers["content-length"]) > limit) return finish(413);
      const signature = req.headers["x-square-hmacsha256-signature"];
      if (!signature || !/^[A-Za-z0-9+/]{43}=$/.test(signature))
        return finish(403);

      const chunks = [];
      let size = 0;
      try {
        for await (const chunk of req) {
          size += chunk.length;
          if (size > limit) return finish(413);
          chunks.push(chunk);
        }
        const raw = Buffer.concat(chunks);
        const expected = createHmac("sha256", signingKey)
          .update(url)
          .update(raw)
          .digest("base64");
        if (!timingSafeEqual(Buffer.from(expected), Buffer.from(signature)))
          return finish(403);
        const event = JSON.parse(
          new TextDecoder("utf-8", { fatal: true }).decode(raw),
        );
        const payment = event?.data?.object?.payment;
        if (
          !["payment.created", "payment.updated"].includes(event?.type) ||
          !validId(event.event_id) ||
          event.data?.type !== "payment" ||
          !validId(payment?.id) ||
          event.data.id !== payment.id
        )
          return finish(400);
        if (event.merchant_id !== merchant || payment.location_id !== location)
          return finish(403);

        // A merchant/location match does not prove this is a booking.
        if (!reconcile) return finish(503);
        try {
          const outcome = await reconcile({
            eventId: event.event_id,
            type: event.type,
            paymentId: payment.id,
          });
          return finish(
            [
              "confirmed",
              "review",
              "refund_review",
              "duplicate",
              "not_completed",
              "unrelated",
            ].includes(outcome)
              ? 200
              : 503,
          );
        } catch {
          return finish(503);
        }
      } catch {
        return finish(400);
      }
    },
  );
}
