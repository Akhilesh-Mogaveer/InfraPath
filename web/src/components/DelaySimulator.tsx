import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { api } from "../lib/api";
import { RISK_COLORS, RISK_LABELS } from "../lib/format";
import { useUI } from "../lib/store";
import { Skel } from "./States";

const W = 440, H = 150, PL = 34, PR = 10, PT = 10, PB = 24;

/** F6: projected priority if this job waits 0–60 days. Recolours the asset on the map live. */
export function DelaySimulator({ assetId, breaks }: { assetId: string; breaks: number[] }) {
  const sim = useQuery({ queryKey: ["simulate", assetId], queryFn: () => api.simulate(assetId) });
  const [days, setDays] = useState(0);
  const setSimClass = useUI((s) => s.setSimClass);
  useEffect(() => () => setSimClass(null), [setSimClass]);
  useEffect(() => setDays(0), [assetId]);

  const series = sim.data?.series ?? [];
  const at = series[days];
  useEffect(() => {
    if (at) setSimClass(days === 0 ? null : { id: assetId, rc: at.risk_class });
  }, [days, at, assetId, setSimClass]);

  const geo = useMemo(() => {
    if (!series.length) return null;
    const top = Math.max(...series.map((s) => s.priority));
    const maxP = Math.max(top * 1.12, 30);
    const x = (d: number) => PL + (d / 60) * (W - PL - PR);
    const y = (p: number) => PT + (1 - p / maxP) * (H - PT - PB);
    const path = series.map((s, i) => `${i ? "L" : "M"}${x(s.day).toFixed(1)},${y(s.priority).toFixed(1)}`).join("");
    const bands = [0, ...breaks, maxP].slice(0, -1).map((lo, i) => ({
      y0: y(Math.min(maxP, [...breaks, maxP][i])), y1: y(lo), c: RISK_COLORS[i],
    }));
    // Label a band edge only if it clears the label below it; the gridline is always drawn.
    const ticks: { v: number; label: boolean }[] = [];
    let lastY = Infinity;
    for (const v of [0, ...breaks].filter((b) => b < maxP)) {
      const label = lastY - y(v) >= 10;
      if (label) lastY = y(v);
      ticks.push({ v, label });
    }
    return { x, y, path, bands, ticks, maxP };
  }, [series, breaks]);

  if (sim.isLoading || !geo || !at) {
    return <div className="flex flex-col gap-2"><Skel h={16} w="60%" /><Skel h={H} /></div>;
  }
  const first = series[0];
  const delta = at.priority - first.priority;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-4">
        <label htmlFor="delay" className="text-sm">
          If this job waits <span className="num font-medium">{days}</span> day{days === 1 ? "" : "s"}
        </label>
        <span className="text-sm num">
          <span className="font-medium">{at.priority.toFixed(1)}</span>{" "}
          <span className="text-muted">{RISK_LABELS[at.risk_class]}</span>
          {days > 0 && <span className="text-ink-2"> (+{delta.toFixed(1)}, {((delta / first.priority) * 100).toFixed(0)}%)</span>}
        </span>
      </div>
      <input id="delay" type="range" min={0} max={60} step={1} value={days} onChange={(e) => setDays(+e.target.value)}
        className="w-full mt-2" aria-valuetext={`${days} days, priority ${at.priority.toFixed(1)}, ${RISK_LABELS[at.risk_class]}`} />
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full mt-1" role="img"
        aria-label={`Projected priority rises from ${first.priority.toFixed(1)} today to ${series[60].priority.toFixed(1)} after 60 days`}>
        {geo.bands.map((b, i) => (
          <rect key={i} x={PL} width={W - PL - PR} y={b.y0} height={Math.max(0, b.y1 - b.y0)} fill={b.c} opacity={0.28} />
        ))}
        {geo.ticks.map(({ v, label }) => (
          <g key={v}>
            <line x1={PL} x2={W - PR} y1={geo.y(v)} y2={geo.y(v)} stroke="var(--color-rule-2)" strokeWidth={0.5} />
            {label && <text x={PL - 4} y={geo.y(v) + 3} textAnchor="end" fontSize={9} fill="var(--color-muted)" className="num">{v}</text>}
          </g>
        ))}
        {[0, 15, 30, 45, 60].map((d) => (
          <text key={d} x={geo.x(d)} y={H - 8} textAnchor="middle" fontSize={9} fill="var(--color-muted)" className="num">
            {d === 0 ? "today" : `${d} d`}
          </text>
        ))}
        <path d={geo.path} fill="none" stroke="var(--color-ink)" strokeWidth={1.6} />
        <line x1={geo.x(days)} x2={geo.x(days)} y1={PT} y2={H - PB} stroke="var(--color-accent)" strokeWidth={1} />
        <circle cx={geo.x(days)} cy={geo.y(at.priority)} r={4} fill={RISK_COLORS[at.risk_class]} stroke="var(--color-ink)" strokeWidth={1.2} />
      </svg>
      <p className="text-xs text-muted mt-1">
        {sim.data?.monsoon
          ? "Heavy rain is forecast, so silt and water damage compound with every day of delay."
          : "Projection assumes normal weather. Turn on heavy rain to see the monsoon curve."}{" "}
        Condition falls to <span className="num">{at.condition.toFixed(0)}</span> of 100 by day {days}.
      </p>
    </div>
  );
}
