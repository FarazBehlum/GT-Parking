import { useRef, useState } from "react";
import { RefreshCw, WifiOff } from "lucide-react";
import { zone } from "./model";

// Shown while refreshes fail for lack of a connection. The page keeps its last
// data and any open form; see Session in page.tsx.
export function ConnectionNotice({
  since,
  retry,
}: {
  // Time of the last good refresh, or 0 while connected.
  since: number;
  retry: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const before = useRef<HTMLElement | null>(null);
  return (
    <div role="status" className="connectionStatus">
      {since > 0 && (
        <div className="connectionNotice">
          <WifiOff size={20} aria-hidden="true" />
          <p>
            <strong>Connection lost.</strong> Last updated{" "}
            {new Intl.DateTimeFormat("en-US", {
              hour: "numeric",
              minute: "2-digit",
              timeZone: zone,
            }).format(since)}
            . Newer changes may be missing.
          </p>
          <button
            type="button"
            aria-disabled={busy}
            onFocus={(e) => {
              before.current = e.relatedTarget as HTMLElement | null;
            }}
            onClick={async (e) => {
              const button = e.currentTarget;
              if (busy) return;
              setBusy(true);
              await retry();
              setBusy(false);
              // Once connected this button is gone; go back to the form.
              requestAnimationFrame(() => {
                if (!button.isConnected) before.current?.focus();
              });
            }}
          >
            <RefreshCw size={16} aria-hidden="true" />
            {busy ? "Trying…" : "Try again"}
          </button>
        </div>
      )}
    </div>
  );
}
