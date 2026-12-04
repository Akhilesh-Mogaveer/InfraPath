import { CloudRain } from "lucide-react";
import type { Summary } from "../lib/api";
import { int } from "../lib/format";
import { Skel } from "./States";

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
    <div role="status" className="shrink-0 bg-accent text-paper">
      <div className="flex items-center gap-3 px-4 pt-2 text-sm">
        <CloudRain size={16} aria-hidden />
        <p className="min-w-0">
          {simulated && <span className="font-semibold">Simulated forecast: </span>}
          <span className="font-medium">Heavy rain forecast</span>
          <span className="opacity-60"> · </span>
          <span className="num">{r.max_mm.toFixed(0)} mm {r.max_day?.slice(0, 3)}</span>
          {!simulated && wettest?.zone && <span className="opacity-80"> in {wettest.zone}</span>}
          <span className="opacity-60"> · </span>
          <span className="num">{plural(s.escalated, "asset", "assets")} escalated</span>{" "}
          <span className="num opacity-85">
            ({plural(s.drains_escalated, "drain", "drains")}, {plural(s.roads_escalated, "low-lying road", "low-lying roads")})
          </span>
        </p>
        {onView && s.escalated > 0 && (
          <button type="button" onClick={onView} aria-pressed={viewing}
            className="ml-auto shrink-0 px-2.5 py-1 rounded-[5px] border border-paper/70 text-xs font-medium hover:bg-paper hover:text-accent">
            {viewing ? "Show full queue" : "View escalated"}
          </button>
        )}
      </div>
      <p className="px-4 pb-1.5 pl-11 text-xs opacity-85">
        Rainfall forecast, not a flood prediction.{" "}
        {simulated
          ? <>Preset values <span className="num">{r.days.map((d) => d.mm.toFixed(0)).join(" / ")}</span> mm replace the live forecast for this demo.</>
          : <>Open-Meteo, one forecast per zone{r.note ? `. ${r.note}` : "."}</>}
        {" "}Threshold <span className="num">{r.threshold.toFixed(0)}</span> mm/day.
      </p>
    </div>
  );
}

function Fig({ value, label, sub, loading }: { value: React.ReactNode; label: string; sub?: React.ReactNode; loading?: boolean }) {
  return (
    <div className="px-4 py-2.5 border-l border-rule first:border-l-0 min-w-0">
      <div className="text-xs text-muted">{label}</div>
      {loading ? <Skel w={72} h={24} className="mt-1" /> : <div className="num text-2xl font-medium tracking-[-0.01em] mt-0.5">{value}</div>}
      <div className="text-xs text-ink-2 truncate h-4">{loading ? null : sub}</div>
    </div>
  );
}

export function KeyFigures({ s, loading }: { s?: Summary; loading: boolean }) {
  const rainDays = s?.rain.days ?? [];
  return (
    <section aria-label="Key figures" className="shrink-0 grid grid-cols-4 border-b border-rule bg-paper">
      <Fig loading={loading} label="Open cases" value={s && int(s.open_cases)}
        sub={s && <><span className="num">{int(s.reports_60d)}</span> citizen reports, last 60 days</>} />
      <Fig loading={loading} label="High-risk assets (High + Severe)" value={s && int(s.high_risk_assets)}
        sub={s && <>of <span className="num">{int(s.assets_total)}</span> assets; <span className="num">{int(s.severe_assets)}</span> Severe</>} />
      <Fig loading={loading} label="Silent wards" value={s && s.silent_wards.length}
        sub={s && (s.silent_wards.length ? s.silent_wards.map((z) => z.name).join(", ") : "None flagged")} />
      <Fig loading={loading} label="Rain forecast, next 3 days"
        value={s && <>{s.rain.max_mm.toFixed(0)}<span className="text-md text-muted font-normal"> mm max</span></>}
        sub={s && (rainDays.length
          ? <span className="num">{rainDays.map((d) => `${d.day.slice(0, 3)} ${d.mm.toFixed(0)}`).join("  ")}</span>
          : "Forecast unavailable, using 0 mm")} />
    </section>
  );
}
