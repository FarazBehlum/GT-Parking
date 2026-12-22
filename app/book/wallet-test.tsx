"use client";
import { useEffect, useRef, useState } from "react";

export type Hold = {
  token: string;
  appId: string;
  location: string;
  expires: string;
  cents: number;
};
type Apple = {
  tokenize(): Promise<{ status: string; token?: string }>;
  destroy?: () => Promise<void>;
};
type Square = {
  payments(
    app: string,
    loc: string,
  ): {
    paymentRequest(q: object): unknown;
    applePay(req: unknown): Promise<Apple>;
  };
};
const getSquare = () => (window as Window & { Square?: Square }).Square;
function loadSquare() {
  if (getSquare()) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.onload = () => resolve();
    script.onerror = () => {
      script.remove();
      reject(Error("Unable to load Square"));
    };
    script.src = "https://sandbox.web.squarecdn.com/v1/square.js";
    document.head.appendChild(script);
  });
}
export async function walletRequest(data: Record<string, unknown>) {
  const invite = location.hash.slice(1);
  if (!/^[0-9a-f]{32}$/.test(invite))
    throw Error(
      "Open the complete test link in Safari, including the part after #.",
    );
  const r = await fetch("/book/test/api", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
    body: JSON.stringify({ ...data, invite }),
  });
  const payload = await r.json();
  if (!r.ok) throw Error(payload.error || "Sandbox unavailable.");
  return payload;
}

export default function WalletTest({
  hold,
  amount,
  onDone,
  back,
}: {
  hold: Hold;
  amount: string;
  onDone: (id: number) => void;
  back: () => void;
}) {
  const apple = useRef<Apple | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "unavailable">(
    "loading",
  );
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    let disposed = false;
    const timer = setTimeout(
      () => setExpired(true),
      Math.max(0, Date.parse(hold.expires) - Date.now() - 5000),
    );
    async function init() {
      if (!("ApplePaySession" in window)) return setState("unavailable");
      try {
        await loadSquare();
        const sdk = getSquare();
        if (disposed || !sdk || !hold.appId.startsWith("sandbox-"))
          throw Error();
        const payments = sdk.payments(hold.appId, hold.location);
        const quote = payments.paymentRequest({
          countryCode: "US",
          currencyCode: "USD",
          total: {
            label: "GT Parking Sandbox",
            amount: (hold.cents / 100).toFixed(2),
          },
        });
        const wallet = await payments.applePay(quote);
        if (disposed) {
          void wallet.destroy?.();
          return;
        }
        apple.current = wallet;
        setState("ready");
      } catch {
        if (!disposed) setState("unavailable");
      }
    }
    void init();
    return () => {
      disposed = true;
      clearTimeout(timer);
      void apple.current?.destroy?.();
      apple.current = null;
    };
  }, [hold]);
  async function pay(method: "apple-pay" | "test-card") {
    if (expired || busy) return;
    setBusy(true);
    setIssue("");
    try {
      let source;
      if (method === "apple-pay") {
        // Safari requires tokenization directly inside the click handler.
        const result = await apple.current?.tokenize();
        if (result?.status !== "OK" || !result.token) {
          setIssue("Apple Pay wasn’t completed. You can try again.");
          return;
        }
        source = result.token;
      }
      const result = await walletRequest({
        op: "pay",
        method,
        source,
        token: hold.token,
        cents: hold.cents,
      });
      if (
        result.state !== "confirmed" ||
        result.cents !== hold.cents ||
        !Number.isInteger(result.rental)
      )
        throw Error("Test reservation could not be confirmed.");
      onDone(result.rental);
    } catch (e) {
      setIssue(
        e instanceof Error && method === "test-card"
          ? e.message
          : "Apple Pay wasn’t completed. Check Wallet or use the Sandbox test card.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="walletTest">
      <p>
        Test total <strong>{amount}</strong>. Square Sandbox won’t charge your
        card or reserve a real space.
      </p>
      {expired ? (
        <p role="alert">
          Your test hold has expired. Please choose your dates again.
        </p>
      ) : (
        <>
          {state === "loading" && (
            <p role="status">Checking Apple Pay availability…</p>
          )}
          {state === "ready" && (
            <button
              aria-label="Pay with Apple Pay"
              type="button"
              className="bookWalletButton"
              onClick={() => void pay("apple-pay")}
              disabled={busy}
            />
          )}
          {state === "unavailable" && (
            <p>
              For Apple Pay, open this link directly in Safari on an iPhone with
              a card in Wallet.
            </p>
          )}
          <button
            type="button"
            className="bookTestCard"
            disabled={busy}
            onClick={() => void pay("test-card")}
          >
            Use Square’s test card · {amount}
          </button>
        </>
      )}
      {busy && <p role="status">Waiting for Square…</p>}
      {issue && <p role="alert">{issue}</p>}
      <button className="bookBack" type="button" disabled={busy} onClick={back}>
        Change dates
      </button>
    </div>
  );
}
