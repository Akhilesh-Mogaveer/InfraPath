import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { api } from "../lib/api";
import { RISK_COLORS, RISK_LABELS } from "../lib/format";
import { useUI } from "../lib/store";
import { Skel } from "./States";

const W = 440, H = 150, PL = 30, PR = 10, PT = 10, PB = 24;

/** F6: projected Priority index if this job waits 0–60 days. Recolours the asset on the map live. */
export function DelaySimulator({ assetId, breaks }: { assetId: string; breaks: number[] }) {
  const sim = useQuery({ queryKey: ["simulate", assetId], queryFn: () => api.simulate(assetId) });
  const [days, setDays] = useState(0);
  const setSimClass = useUI((s) => s.setSimClass);
  useEffect(() => () => setSimClass(null), [setSimClass]);
  useEffect(() => setDays(0), [assetId]);

  const series = sim.data?.series ?? [];
  const at = series[days];
  useEffect(() => {
    if (at) setSimClass(days === 0 ? null : { id: assetId, rc: at.risk_class, index: at.index });
  }, [days, at, assetId, setSimClass]);

  // The y-axis is the 0-100 index, so every asset's chart reads on the same scale as the queue.
  const geo = useMemo(() => {
    if (!series.length) return null;
    const x = (d: number) => PL + (d / 60) * (W - PL - PR);
    const y = (p: number) => PT + (1 - p / 100) * (H - PT - PB);
    const path = series.map((s, i) => `${i ? "L" : "M"}${x(s.day).toFixed(1)},${y(s.index).toFixed(1)}`).join("");
    const edges = [0, ...breaks, 100];
    const bands = edges.slice(0, -1).map((lo, i) => ({ y0: y(edges[i + 1]), y1: y(lo), c: RISK_COLORS[i] }));
    return { x, y, path, bands };
  }, [series, breaks]);

  if (sim.isLoading || !geo || !at || !sim.data) {
    return <div className="flex flex-col gap-2"><Skel h={16} w="60%" /><Skel h={H} /></div>;
  }
  const first = series[0];
  const delta = at.index - first.index;
  const asm = sim.data.assumption;
  return (
    <div>
      <dl className="grid grid-cols-3 border border-rule rounded-sm mb-3" aria-label="Projected Priority index at fixed delays">
        {sim.data.readouts.map((r) => (
          <div key={r.day} className="px-3 py-2 border-l border-rule first:border-l-0">
            <dt className="text-xs text-muted">{r.day === 0 ? "Day 0, today" : `Day ${r.day}`}</dt>
            <dd className="flex items-baseline gap-1.5 mt-0.5">
              <span aria-hidden className="inline-block size-2.5 rounded-[2px] border border-black/10 self-center" style={{ background: RISK_COLORS[r.risk_class] }} />
              <span className="num text-lg font-semibold">{r.index}</span>
              <span className="num text-xs text-muted">/100</span>
              <span className="text-xs text-ink-2">{RISK_LABELS[r.risk_class]}</span>
            </dd>
          </div>
        ))}
      </dl>
      <div className="flex items-baseline justify-between gap-4">
        <label htmlFor="delay" className="text-sm">
          If this job waits <span className="num font-medium">{days}</span> day{days === 1 ? "" : "s"}
        </label>
        <span className="text-sm num" aria-live="polite">
          <span className="font-medium">{at.index}</span><span className="text-muted">/100</span>{" "}
          <span className="text-ink-2">{RISK_LABELS[at.risk_class]}</span>
          {days > 0 && <span className="text-muted"> (+{delta})</span>}
        </span>
      </div>
      <input id="delay" type="range" min={0} max={60} step={1} value={days} onChange={(e) => setDays(+e.target.value)}
        className="w-full mt-2" aria-valuetext={`${days} days, index ${at.index} of 100, ${RISK_LABELS[at.risk_class]}`} />
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full mt-1" role="img"
        aria-label={`Projected Priority index rises from ${first.index} today to ${series[60].index} after 60 days`}>
        {geo.bands.map((b, i) => (
          <rect key={i} x={PL} width={W - PL - PR} y={b.y0} height={Math.max(0, b.y1 - b.y0)} fill={b.c} opacity={0.28} />
        ))}
        {[0, ...breaks, 100].map((v) => (
          <g key={v}>
            <line x1={PL} x2={W - PR} y1={geo.y(v)} y2={geo.y(v)} stroke="var(--color-rule-2)" strokeWidth={0.5} />
            {(v === 0 || v >= 25) && <text x={PL - 4} y={geo.y(v) + 3} textAnchor="end" fontSize={9} fill="var(--color-muted)" className="num">{v}</text>}
          </g>
        ))}
        {[0, 15, 30, 45, 60].map((d) => (
          <g key={d}>
            {(d === 15 || d === 30) && <line x1={geo.x(d)} x2={geo.x(d)} y1={PT} y2={H - PB} stroke="var(--color-rule-2)" strokeWidth={0.5} strokeDasharray="2 2" />}
            <text x={geo.x(d)} y={H - 8} textAnchor="middle" fontSize={9} fill="var(--color-muted)" className="num">
              {d === 0 ? "today" : `${d} d`}
            </text>
          </g>
        ))}
        <path d={geo.path} fill="none" stroke="var(--color-ink)" strokeWidth={1.6} />
        <line x1={geo.x(days)} x2={geo.x(days)} y1={PT} y2={H - PB} stroke="var(--color-accent)" strokeWidth={1} />
        <circle cx={geo.x(days)} cy={geo.y(at.index)} r={4} fill={RISK_COLORS[at.risk_class]} stroke="var(--color-ink)" strokeWidth={1.2} />
      </svg>
      <p className="text-xs text-ink-2 mt-1">
        Grows <span className="num">{(asm.rate_per_day * 100).toFixed(1)}%</span> of today’s index per day
        {asm.rain_applies
          ? <>, × <span className="num">{asm.multiplier.toFixed(2)}</span> (1 + D) while heavy rain is forecast for this zone</>
          : sim.data.monsoon ? <>; rain does not speed up this asset type</> : <> in normal weather</>}
        . Condition falls to <span className="num">{at.condition.toFixed(0)}</span> of 100 by day {days}.
      </p>
      <p className="text-xs text-muted mt-1">{sim.data.label}</p>
    </div>
  );
}
