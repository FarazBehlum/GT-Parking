import { testCredentials } from "./receiver-credentials.mjs";
import { prepareReceiver } from "../tools/receiver-credentials.mjs";
import { receiverInstall } from "./booking-fixture.mjs";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { once } from "node:events";
import { PGlite } from "@electric-sql/pglite";

export async function testReconciliation(source, checkout) {
  const db = new PGlite({ loadDataDir: await source.dumpDataDir("none") });
  const credentials = testCredentials();
  const { merchant, location, signingKey } = credentials;
  const original = {
    id: "first",
    order_id: "order-" + checkout.token,
    location_id: location,
    total_money: { amount: checkout.cents, currency: "USD" },
    status: "COMPLETED",
    created_at: new Date().toISOString(),
    note: "GT Parking online reservation",
  };
  let current = original,
    requests = 0,
    outage = true;
  const server = prepareReceiver({
    db,
    credentials,
    request: async (url, options) => {
      assert.equal(
        options.headers.Authorization,
        "Bearer fictional-access-token",
      );
      requests++;
      if (outage) return new Response(null, { status: 429 });
      return Response.json(
        url.endsWith("/locations/" + location)
          ? {
              location: {
                id: location,
                merchant_id: merchant,
                status: "ACTIVE",
                currency: "USD",
              },
            }
          : { payment: current },
      );
    },
  });
  const count = async (table) =>
    (await db.query("select count(*)::int n from " + table)).rows[0].n;
  const receipts = () => count("payments");
  const events = () => count("gt_receiver.square_events");
  async function deliver(
    event_id,
    expected = 200,
    id = current.id,
    key = signingKey,
  ) {
    const body = JSON.stringify({
      event_id,
      merchant_id: merchant,
      type: "payment.updated",
      data: {
        id,
        type: "payment",
        object: { payment: { id, location_id: location } },
      },
    });
    const route = "/book/api?webhook";
    const signature = createHmac("sha256", key)
      .update("https://book.gttruckparking.com" + route + body)
      .digest("base64");
    const response = await fetch(
      "http://127.0.0.1:" + server.address().port + route,
      {
        method: "POST",
        body,
        headers: { "x-square-hmacsha256-signature": signature },
      },
    );
    assert.equal(response.status, expected, event_id);
  }
  try {
    await db.exec(receiverInstall);
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const before = await receipts();
    await deliver("invalid", 403, current.id, "wrong-key");
    assert.equal(requests, 0);
    await deliver("race", 503);
    assert.equal(requests, 1);
    assert.equal(await events(), 0);
    assert.equal(await receipts(), before);
    outage = false;
    current = { ...original, status: "PENDING" };
    await deliver("waiting");
    current = { ...original, order_id: "unattached" };
    await deliver("race", 503);
    current = { ...current, note: "", id: "other" };
    await deliver("outside");
    current = { ...original, location_id: "wrong" };
    await deliver("wrong-location", 503);
    current = original;
    await deliver("wrong-id", 503, "other");
    assert.equal(await events(), 2);
    assert.equal(await receipts(), before);

    // Force failure after the receipt insert. The whole transaction must roll back.
    await db.exec(
      "alter table gt_receiver.square_events add constraint fail_commit check (outcome <> 'confirmed')",
    );
    await deliver("race", 503);
    assert.equal(await receipts(), before);
    assert.equal(await events(), 2);
    await db.exec(
      "alter table gt_receiver.square_events drop constraint fail_commit",
    );
    await Promise.all(
      ["race", "race", "later", "later"].map((id) => deliver(id)),
    );
    assert.equal(await events(), 4);
    assert.equal(await receipts(), before + 1);
    current = { ...original, id: "extra" };
    await deliver("race", 503);
    await deliver("extra1");
    await deliver("extra2");
    assert.equal(await count("gt_internal.online_extra_payments"), 1);
    current = { ...original, refunded_money: { currency: "USD", amount: 100 } };
    await deliver("refund");
    await deliver("refund2");
    assert.equal(
      await count(
        "desk_items where note like 'Check Square refund for online payment first%'",
      ),
      1,
    );
    assert.equal(await receipts(), before + 1);
    for (const [index, currency, amount] of [
      [1, "USD", 1],
      [2, "CAD", checkout.cents],
    ]) {
      const order = "order-" + index;
      await db.query(
        `
        insert into gt_internal.online_bookings
          (token,space,first_day,last_day,plan,cents,guest,actor,order_id,link_id)
        select gen_random_uuid(),space,first_day+($2::int*30),last_day+($2::int*30),
          plan,cents,guest,actor,$1,'link-'||$1
        from gt_internal.online_bookings where order_id=$3`,
        [order, index, original.order_id],
      );
      current = { ...original, order_id: order };
      await deliver("reused-" + index, 503);
      current = {
        ...current,
        id: "mismatch-" + index,
        total_money: { currency, amount },
      };
      await deliver(current.id);
      const { rows } = await db.query(
        "select state, rental from gt_internal.online_bookings where order_id=$1",
        [order],
      );
      assert.deepEqual(rows, [{ state: "review", rental: null }]);
    }
    assert.equal(await receipts(), before + 1);

    // A free sale on the Square register is not a booking and needs no retry.
    const free = { total_money: { amount: 0, currency: "USD" } };
    current = { ...original, ...free, id: "free", order_id: "desk", note: "" };
    await deliver("free-sale");
    // On a booking, or with a broken amount, it is still refused.
    current = { ...original, ...free, id: "free-booking" };
    await deliver("free-booking", 503);
    current = { ...original, ...free, id: "free-tagged", order_id: "desk" };
    await deliver("free-tagged", 503);
    for (const [index, amount] of [-1, 0.5, "0", null].entries()) {
      current = {
        ...original,
        id: "broken",
        order_id: "desk",
        note: "",
        total_money: { amount, currency: "USD" },
      };
      await deliver("broken-" + index, 503);
    }
    assert.equal(await receipts(), before + 1);
    console.log(
      "Signed reconciliation, rollback, retries, duplicate and refund checks passed",
    );
  } finally {
    server.close();
    await db.close();
  }
}
