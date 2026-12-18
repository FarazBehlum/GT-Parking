import { useEffect, useRef, useState } from "react";
import { Clock } from "lucide-react";
import { zone } from "./model";

// Shown five minutes before an automatic sign-out or lock. "idle" can be
// extended; "limit" is the fixed 12-hour sign-in and can only be acknowledged.
export type Warning = { until: number; kind: "idle" | "limit" };

const clockTime = (at: number) =>
  new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: zone,
  }).format(at);

function left(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
}

export function SessionWarning({
  warning,
  verb,
  stay,
  leave,
}: {
  warning: Warning;
  // "sign out" for hosted staging, "lock" for the desktop trial.
  verb: "sign out" | "lock";
  stay: () => void;
  leave?: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const node = dialog.current!;
    if (!node.open) node.showModal();
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      clearInterval(timer);
      if (node.open) node.close();
    };
  }, []);
  const idle = warning.kind === "idle";
  const done = verb === "lock" ? "locks" : "signs you out";
  return (
    <dialog
      ref={dialog}
      className="sessionWarning"
      role="alertdialog"
      aria-labelledby="sessionWarningTitle"
      aria-describedby="sessionWarningText"
      onCancel={(e) => {
        e.preventDefault();
        stay();
      }}
    >
      <h2 id="sessionWarningTitle">
        <Clock size={20} aria-hidden="true" />
        {idle
          ? verb === "lock"
            ? "Locking soon"
            : "Signing out soon"
          : "Sign-in ends soon"}
      </h2>
      <p id="sessionWarningText">
        {idle
          ? "No activity for 40 minutes. GT Parking " + done + " in "
          : "Sign-ins last 12 hours. GT Parking " +
            done +
            " at " +
            clockTime(warning.until) +
            ", in "}
        <strong className="sessionCountdown">
          {left(warning.until - now)}
        </strong>
        . If that happens, unfinished entries are kept until you sign back in.
      </p>
      <div className="sessionActions">
        <button className="primary" autoFocus onClick={stay}>
          {idle ? "Stay signed in" : "OK"}
        </button>
        {leave && (
          <button onClick={leave}>
            {verb === "lock" ? "Lock now" : "Sign out now"}
          </button>
        )}
      </div>
    </dialog>
  );
}
