import { useEffect, useState, type ReactNode, type FormEvent } from "react";
import { call, lockTrial, savedTrialKey, trialKey } from "./model";
import { LockKeyhole } from "lucide-react";
import "./trial-gate.css";

export function TrialGate({ children }: { children: ReactNode }) {
  const [active, open] = useState(false),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [activate, toggle] = useState(false);
  const [status, set] = useState<{
    setup: boolean;
    name?: string;
    email?: string;
  }>();
  useEffect(() => {
    function locked() {
      open(false);
      toggle(false);
      fail("Trial locked. Sign in again.");
    }
    window.addEventListener("trialLocked", locked);
    let cancelled = false;
    async function restore() {
      const key = savedTrialKey();
      if (key) {
        trialKey(key);
        try {
          await call("localCheck");
          if (!cancelled) {
            set({ setup: false });
            open(true);
          }
          return;
        } catch {
          if (cancelled) return;
          trialKey("");
        }
      }
      try {
        const result = await call("localStatus");
        if (!cancelled) set(result);
      } catch (e) {
        if (!cancelled) fail((e as Error).message);
      }
    }
    void restore();
    return () => {
      cancelled = true;
      window.removeEventListener("trialLocked", locked);
    };
  }, []);
  useEffect(() => {
    if (!active) return;
    let last = Date.now(),
      sent = last;
    function check() {
      if (Date.now() - last >= 45 * 60_000) {
        void lockTrial();
        return false;
      }
      return true;
    }
    function touch(event: Event) {
      if (!event.isTrusted || !check()) return;
      last = Date.now();
      if (last - sent > 15000) {
        sent = last;
        void call("localTouch").catch(() => void lockTrial());
      }
    }
    const events = ["keydown", "pointerdown", "wheel", "touchmove"];
    events.forEach((k) => window.addEventListener(k, touch, { passive: true }));
    const timer = setInterval(check, 1000);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(timer);
      events.forEach((k) => window.removeEventListener(k, touch));
      document.removeEventListener("visibilitychange", check);
    };
  }, [active]);
  if (active) return children;
  const setup = status?.setup,
    creating = setup || activate;
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const f = new FormData(e.currentTarget),
      password = String(f.get("password"));
    if (creating && password !== f.get("confirm"))
      return fail("Passwords do not match.");
    wait(true);
    fail("");
    try {
      const { key } = await call(
        setup ? "localSetup" : activate ? "localActivate" : "localLogin",
        {
          email: String(f.get("email")),
          password,
          code: String(f.get("code") || ""),
        },
      );
      if (!key) throw Error("Reopen the trial from the desktop.");
      trialKey(key);
      set({ setup: false });
      open(true);
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <main className="trialGate">
      <section>
        <strong>
          <LockKeyhole size={17} /> GT Parking · Private trial
        </strong>
        <h1>
          {!status
            ? "Opening trial"
            : setup
              ? "Set up administrator"
              : activate
                ? "Activate account"
                : "Employee sign-in"}
        </h1>
        {setup && (
          <p>
            Set a private password for {status?.name} on this computer. Keep it
            in a password manager.
          </p>
        )}
        {error && <p role="alert">{error}</p>}
        {status && (
          <form key={String(activate)} onSubmit={submit}>
            <label>
              Email
              <input
                type="email"
                required
                name="email"
                autoComplete="username"
                readOnly={setup}
                defaultValue={status.email}
              />
            </label>
            {activate && (
              <label>
                Activation code
                <input required name="code" autoComplete="one-time-code" />
              </label>
            )}
            <label>
              {creating ? "New password · 15–128 characters" : "Password"}
              <input
                required
                minLength={15}
                maxLength={128}
                name="password"
                type="password"
                autoComplete={creating ? "new-password" : "current-password"}
              />
            </label>
            {creating && (
              <label>
                Confirm password
                <input
                  type="password"
                  required
                  name="confirm"
                  autoComplete="new-password"
                />
              </label>
            )}
            <button className="primary" disabled={busy}>
              {busy
                ? "Please wait…"
                : setup
                  ? "Create administrator"
                  : activate
                    ? "Activate and sign in"
                    : "Sign in"}
            </button>
            {!setup && (
              <button
                disabled={busy}
                type="button"
                onClick={() => {
                  toggle(!activate);
                  fail("");
                }}
              >
                {activate ? "Back to sign-in" : "Activate account"}
              </button>
            )}
          </form>
        )}
        <small>Locks after 45 minutes of inactivity.</small>
      </section>
    </main>
  );
}
