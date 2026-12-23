// Server-only preparation. No environment loading or default network transport.
const base = "https://connect.squareup.com/v2/";
const id = (value) =>
  typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const invalid = () => new Error("Square verification unavailable");

export function squareLookup({ merchant, location, token, request }) {
  if (
    !id(merchant) ||
    !id(location) ||
    typeof token !== "string" ||
    !/^[!-~]+$/.test(token) ||
    typeof request !== "function"
  )
    throw invalid();

  async function get(path, signal) {
    const response = await request(base + path, {
      method: "GET",
      redirect: "error",
      credentials: "omit",
      cache: "no-store",
      signal,
      headers: {
        Accept: "application/json",
        Authorization: "Bearer " + token,
        "Square-Version": "2026-12-16",
      },
    });
    if (
      response.status !== 200 ||
      response.redirected ||
      !/^application\/json(?:;|$)/i.test(
        response.headers.get("content-type") || "",
      )
    ) {
      await response.body?.cancel();
      throw invalid();
    }
    const chunks = [];
    let size = 0;
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > 262144) throw invalid();
      chunks.push(chunk);
    }
    const body = JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)),
    );
    if (
      !body ||
      body.errors?.length ||
      (body.errors != null && !Array.isArray(body.errors))
    )
      throw invalid();
    return body;
  }

  async function checkLocation(signal) {
    const { location: site } = await get("locations/" + location, signal);
    if (
      site?.id !== location ||
      site.merchant_id !== merchant ||
      site.status !== "ACTIVE" ||
      site.currency !== "USD"
    )
      throw invalid();
  }

  const lookup = async (paymentId) => {
    if (!id(paymentId)) throw invalid();
    try {
      const signal = AbortSignal.timeout(5000);
      await checkLocation(signal);
      const { payment: p } = await get("payments/" + paymentId, signal);
      if (
        p?.id !== paymentId ||
        p.location_id !== location ||
        !["APPROVED", "PENDING", "COMPLETED", "CANCELED", "FAILED"].includes(
          p.status,
        ) ||
        (p.order_id != null && !id(p.order_id))
      )
        throw invalid();
      // Keep customer, card and receipt details out of the reconciliation interface.
      const {
        id: key,
        order_id,
        location_id,
        status,
        total_money,
        created_at,
        refunded_money,
        refund_ids,
        note,
      } = p;
      return {
        id: key,
        order_id,
        location_id,
        status,
        total_money,
        created_at,
        refunded_money,
        refund_ids,
        note: note === "GT Parking online reservation" ? note : undefined,
      };
    } catch {
      // Do not propagate request headers, provider payloads or network diagnostics.
      throw invalid();
    }
  };
  // Startup check. Reads the location only.
  lookup.checkLocation = async () => {
    try {
      await checkLocation(AbortSignal.timeout(5000));
    } catch {
      throw invalid();
    }
  };
  return lookup;
}
