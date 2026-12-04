import { CloudRain } from "lucide-react";
import type { Summary } from "../lib/api";
import { int } from "../lib/format";
import { InfoTip } from "./InfoTip";

const plural = (n: number, one: string, many: string) => `${int(n)} ${n === 1 ? one : many}`;

/** F6: shown when any day in any zone's 3-day forecast reaches the policy threshold. */
export function RainBanner({ s, viewing, onView }: { s?: Summary; viewing?: boolean; onView?: () => void }) {
  if (!s) return null;
  const r = s.rain;
  if (!r.active) {
    // Below the threshold there is no banner, but a missing forecast must never pass silently.
    return r.note ? (
      <div role="status" className="shrink-0 px-4 py-1.5 border-b border-rule bg-paper-2 text-xs text-ink-2">{r.note}</div>
    ) : null;
  }
  const simulated = r.source === "simulated";
  const wettest = r.days.find((d) => d.mm === r.max_mm);
  return (
    <div role="status" className="shrink-0 flex items-center gap-3 px-5 h-10 border-b border-rule bg-accent-soft border-l-[3px] border-l-accent text-sm">
      <CloudRain size={16} aria-hidden className="text-accent shrink-0" />
      <p className="min-w-0 truncate">
        {simulated && <span className="font-semibold">Simulated forecast · </span>}
        <span className="font-medium">Heavy rain</span>
        <span className="text-muted"> · </span>
        <span className="num">{r.max_mm.toFixed(0)} mm {r.max_day?.slice(0, 3)}</span>
        {!simulated && wettest?.zone && <span className="text-ink-2"> in {wettest.zone}</span>}
        <span className="text-muted"> · </span>
        <span className="num">{plural(s.escalated, "asset", "assets")} escalated</span>{" "}
        <span className="num text-ink-2">({plural(s.drains_escalated, "drain", "drains")}, {plural(s.roads_escalated, "road", "roads")})</span>
      </p>
      <InfoTip label="About this forecast">
        Rainfall forecast, not a flood prediction.{" "}
        {simulated
          ? <>Demo preset <span className="num">{r.days.map((d) => d.mm.toFixed(0)).join(" / ")}</span> mm for the next 3 days.</>
          : <>Open-Meteo, one forecast per zone{r.note ? `. ${r.note}` : "."}</>}
        {" "}Threshold <span className="num">{r.threshold.toFixed(0)}</span> mm/day.
      </InfoTip>
      {onView && s.escalated > 0 && (
        <button type="button" onClick={onView} aria-pressed={viewing}
          className="ml-auto shrink-0 px-2.5 py-1 rounded-sm border border-accent text-accent text-sm font-medium hover:bg-accent hover:text-paper">
          {viewing ? "Show full queue" : "View escalated"}
        </button>
      )}
    </div>
  );
}
