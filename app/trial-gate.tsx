import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type FormEvent,
} from "react";
import { call, lockTrial, savedTrialKey, trialKey } from "./model";
import { LockKeyhole } from "lucide-react";
import "./trial-gate.css";
import { SessionWarning, type Warning } from "./session-warning";

const idleLimit = 45 * 60_000,
  warnBefore = 5 * 60_000;

export function TrialGate({ children }: { children: ReactNode }) {
  const [active, open] = useState(false),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [activate, toggle] = useState(false),
    [warning, setWarning] = useState<Warning>();
  const last = useRef(0),
    sent = useRef(0);
  const [status, set] = useState<{
    setup: boolean;
    name?: string;
    email?: string;
  }>();
  useEffect(() => {
    function locked() {
      open(false);
      setWarning(undefined);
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
    last.current = sent.current = Date.now();
    function check() {
      const idleEnd = last.current + idleLimit;
      if (Date.now() >= idleEnd) {
        void lockTrial();
        return false;
      }
      const next: Warning | undefined =
        idleEnd - Date.now() <= warnBefore
          ? { until: idleEnd, kind: "idle" }
          : undefined;
      setWarning((w) => (w?.until === next?.until ? w : next));
      return true;
    }
    function touch(event: Event) {
      // The warning handles its own buttons (see hosted-gate.tsx).
      if (
        event.target instanceof Element &&
        event.target.closest(".sessionWarning")
      )
        return;
      if (!event.isTrusted || !check()) return;
      last.current = Date.now();
      if (last.current - sent.current > 15000) {
        sent.current = last.current;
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
  if (active)
    return (
      <>
        {children}
        {warning && (
          <SessionWarning
            warning={warning}
            verb="lock"
            stay={() => {
              last.current = sent.current = Date.now();
              setWarning(undefined);
              void call("localTouch").catch(() => void lockTrial());
            }}
            leave={() => void lockTrial()}
          />
        )}
      </>
    );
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
