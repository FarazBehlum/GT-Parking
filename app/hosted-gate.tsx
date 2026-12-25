import { useEffect, useRef, useState } from "react";
import { client, ConnectionError, unreachable } from "./model";
import { LoginBrand } from "./login-brand";
import { SessionWarning, type Warning } from "./session-warning";
import { signOut } from "./resume";

// Only a refusal ends the session. The idle and 12-hour limits still run here
// while the server is out of reach, and it checks access again on every request.
const unlessOffline = (end: () => void) => (e: unknown) => {
  if (!(e instanceof ConnectionError)) end();
};

const idleLimit = 45 * 60_000,
  warnBefore = 5 * 60_000;

async function session(action: string) {
  const { data, error, status } = await client!.rpc("employee_session", {
    action,
  });
  if (error && unreachable(status)) throw new ConnectionError();
  if (error)
    throw Error("Employee access required or session expired. Sign in again.");
  return data;
}

export function HostedGate({ children }: { children: React.ReactNode }) {
  const auth = client!.auth;
  const [step, setStep] = useState<"login" | "setup" | "verify" | "open">(
    "login",
  );
  const [factors, setFactors] = useState<{ id: string; name: string }[]>([]);
  const [qr, setQr] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const deadline = useRef(0);
  const generation = useRef(0);
  const last = useRef(0),
    sent = useRef(0),
    limitSeen = useRef(0);
  const [warning, setWarning] = useState<Warning>();
  useEffect(() => {
    let cancelled = false;
    async function restore() {
      try {
        const { data } = await auth.getSession();
        if (cancelled || !data.session) return;
        // A reload can reopen only a completed, still-active employee session.
        const result = await session("check");
        if (cancelled) return;
        deadline.current = Date.parse(result.expires);
        setStep("open");
      } catch (e) {
        if (!cancelled)
          setError(
            e instanceof ConnectionError
              ? "Can’t reach GT Parking. Check the connection, then refresh this page."
              : "Session ended. Sign in again.",
          );
      } finally {
        if (!cancelled) setBusy(false);
      }
    }
    void restore();
    return () => {
      cancelled = true;
    };
  }, [auth]);
  useEffect(() => {
    if (step === "login") return;
    last.current = sent.current = Date.now();
    const token = generation.current;
    function close() {
      if (token !== generation.current) return;
      generation.current++;
      setStep("login");
      setFactors([]);
      setQr("");
      setBusy(false);
      setWarning(undefined);
      setError("Session ended. Sign in again.");
      void session("lock")
        .catch(() => {})
        .finally(() => auth.signOut({ scope: "local" }));
    }
    function check() {
      const now = Date.now(),
        idleEnd = last.current + idleLimit;
      if (now >= idleEnd || now >= deadline.current) {
        close();
        return false;
      }
      // Warn five minutes ahead: inactivity can be extended, the 12-hour
      // sign-in limit can only be acknowledged once.
      const next: Warning | undefined =
        step !== "open"
          ? undefined
          : idleEnd - now <= warnBefore
            ? { until: idleEnd, kind: "idle" }
            : deadline.current - now <= warnBefore &&
                limitSeen.current !== deadline.current
              ? { until: deadline.current, kind: "limit" }
              : undefined;
      setWarning((w) =>
        w?.until === next?.until && w?.kind === next?.kind ? w : next,
      );
      return true;
    }
    function activity(e: Event) {
      // The warning handles its own buttons; closing it on pointerdown could
      // let the release land on a control underneath.
      if (e.target instanceof Element && e.target.closest(".sessionWarning"))
        return;
      if (!check() || !e.isTrusted || step !== "open") return;
      last.current = Date.now();
      check();
      if (last.current - sent.current > 15000) {
        sent.current = last.current;
        void session("touch").catch(unlessOffline(close));
      }
    }
    const timer = setInterval(check, 1000);
    const events = ["pointerdown", "keydown", "wheel", "touchstart"];
    events.forEach((n) => window.addEventListener(n, activity));
    function validateOnFocus() {
      if (check() && step === "open")
        void session("check").catch(unlessOffline(close));
    }
    window.addEventListener("focus", validateOnFocus);
    window.addEventListener("hostedLogout", close);
    window.addEventListener("hostedCheck", check);
    const { data } = auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") close();
    });
    return () => {
      data.subscription.unsubscribe();
      clearInterval(timer);
      events.forEach((n) => window.removeEventListener(n, activity));
      window.removeEventListener("focus", validateOnFocus);
      window.removeEventListener("hostedLogout", close);
      window.removeEventListener("hostedCheck", check);
    };
  }, [auth, step]);
  if (step === "open")
    return (
      <>
        {children}
        {warning && (
          <SessionWarning
            key={warning.kind}
            warning={warning}
            verb="sign out"
            stay={() => {
              if (warning.kind === "limit") limitSeen.current = warning.until;
              else {
                last.current = Date.now();
                // Refresh the server session unless activity just did.
                if (last.current - sent.current > 15000) {
                  sent.current = last.current;
                  void session("touch").catch(
                    unlessOffline(() =>
                      window.dispatchEvent(new Event("hostedLogout")),
                    ),
                  );
                }
              }
              window.dispatchEvent(new Event("hostedCheck"));
            }}
            leave={signOut}
          />
        )}
      </>
    );
  return (
    <main className="login">
      <LoginBrand />
      <div className="loginBody">
        {step === "login" && (
          <p className="loginLead">Sign in with your employee account.</p>
        )}
        <form
          key={step}
          onSubmit={async (e) => {
            e.preventDefault();
            if (busy) return;
            const current = generation.current;
            const form = new FormData(e.currentTarget);
            setBusy(true);
            setError("");
            try {
              if (step === "login") {
                const { error } = await auth.signInWithPassword({
                  email: String(form.get("email")).trim(),
                  password: String(form.get("password")),
                });
                if (error)
                  throw Error(
                    "Sign-in failed. Check your details and try again.",
                  );
                deadline.current = Date.now() + 900000;
                if ((await session("status")).mfa) {
                  const result = await auth.mfa.listFactors();
                  if (result.error)
                    throw Error("Could not check authenticators. Try again.");
                  const list = result.data.totp.map((f, i) => ({
                    id: f.id,
                    name: f.friendly_name || "Authenticator " + (i + 1),
                  }));
                  setFactors(list);
                  setStep(list.length ? "verify" : "setup");
                  return;
                }
              } else if (step === "setup") {
                const { data, error } = await auth.mfa.enroll({
                  factorType: "totp",
                  issuer: "GT Parking",
                  friendlyName: "GT Parking " + new Date().toISOString(),
                });
                if (error)
                  throw Error(
                    "Could not start setup. Contact your administrator.",
                  );
                if (current !== generation.current) return;
                setQr(data.totp.qr_code);
                setFactors([{ id: data.id, name: "Authenticator" }]);
                setStep("verify");
                return;
              } else {
                const { error } = await auth.mfa.challengeAndVerify({
                  factorId: String(form.get("factor")),
                  code: String(form.get("code")).trim(),
                });
                if (error)
                  throw Error("Code could not be verified. Try a fresh code.");
              }
              const result = await session("start");
              if (current !== generation.current) return;
              deadline.current = Date.parse(result.expires);
              setQr("");
              setFactors([]);
              setStep("open");
            } catch (e) {
              setError(e instanceof Error ? e.message : "Could not sign in.");
            } finally {
              setBusy(false);
            }
          }}
        >
          {step === "login" ? (
            <>
              <label>
                Employee email
                <input
                  required
                  type="email"
                  name="email"
                  autoComplete="username"
                  spellCheck={false}
                />
              </label>
              <label>
                Password
                <input
                  required
                  type="password"
                  name="password"
                  autoComplete="current-password"
                />
              </label>
            </>
          ) : (
            <>
              <h2>Two-step verification</h2>
              {step === "setup" ? (
                <p>
                  Have your authenticator app ready. You’ll scan a private QR
                  code on this device.
                </p>
              ) : (
                <>
                  {qr && (
                    <>
                      <p>
                        Scan this code in your authenticator app. Keep it
                        private.
                      </p>
                      <img
                        style={{
                          width: "min(100%, 240px)",
                          background: "white",
                        }}
                        src={qr}
                        alt="Private authenticator setup code"
                      />
                    </>
                  )}
                  <label>
                    Authenticator
                    <select name="factor">
                      {factors.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Six-digit code
                    <input
                      required
                      name="code"
                      autoComplete="one-time-code"
                      spellCheck={false}
                      inputMode="numeric"
                      pattern="[0-9]{6}"
                      maxLength={6}
                    />
                  </label>
                </>
              )}
            </>
          )}
          <button className="primary" disabled={busy}>
            {busy
              ? "Please wait…"
              : step === "login"
                ? "Sign in"
                : step === "setup"
                  ? "Set up authenticator"
                  : "Verify code"}
          </button>
          {step !== "login" && (
            <button
              type="button"
              onClick={() => window.dispatchEvent(new Event("hostedLogout"))}
            >
              Cancel
            </button>
          )}
        </form>
        <p role="alert">{error}</p>
      </div>
      <p className="loginFoot">Authorized GT Parking employees only.</p>
    </main>
  );
}
