import { CloudRain } from "lucide-react";
import type { Summary } from "../lib/api";
import { int } from "../lib/format";
import { Skel } from "./States";

export function RainBanner({ s }: { s?: Summary }) {
  if (!s?.rain.active) return null;
  return (
    <div role="status" className="shrink-0 flex items-center gap-3 px-4 py-2 bg-accent text-paper text-sm">
      <CloudRain size={16} aria-hidden />
      <span className="font-medium">Heavy rain forecast</span>
      <span className="num">{s.rain.max_mm.toFixed(0)} mm {s.rain.max_day}</span>
      <span className="opacity-60">·</span>
      <span className="num">{s.drains_escalated} drains escalated</span>
      {s.escalated > s.drains_escalated && (
        <span className="num opacity-80">and {s.escalated - s.drains_escalated} flood-zone road segments</span>
      )}
      <span className="ml-auto text-xs opacity-80">
        {s.rain.source === "simulated" ? "Simulated forecast (demo)" : `Open-Meteo, ${s.rain.source}`}
      </span>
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
          : "Forecast unavailable")} />
    </section>
  );
}
