import { AlertTriangle, WifiOff } from "lucide-react";
import { ApiError } from "../lib/api";

export function Skel({ w = "100%", h = 12, className = "" }: { w?: number | string; h?: number; className?: string }) {
  return <span aria-hidden className={`skeleton block ${className}`} style={{ width: w, height: h }} />;
}

export function ErrorNote({ error, onRetry, compact }: { error: unknown; onRetry?: () => void; compact?: boolean }) {
  const offline = error instanceof ApiError && error.status === 0;
  const msg = error instanceof Error ? error.message : "Something failed while loading this view.";
  return (
    <div role="alert" className={`flex items-start gap-3 border border-rule bg-card ${compact ? "p-3" : "p-4"} rounded-md`}>
      {offline ? <WifiOff size={16} className="mt-0.5 text-warn shrink-0" /> : <AlertTriangle size={16} className="mt-0.5 text-warn shrink-0" />}
      <div className="text-sm">
        <p className="font-medium">{offline ? "Server not reachable" : "Could not load this data"}</p>
        <p className="text-ink-2 mt-0.5">{msg}</p>
        {onRetry && (
          <button onClick={onRetry} className="mt-2 text-accent font-medium underline underline-offset-2">
            Try again
          </button>
        )}
      </div>
    </div>
  );
}
