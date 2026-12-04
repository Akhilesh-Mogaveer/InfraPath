import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { EquityCalc } from "../components/Calcs";
import { CityMap } from "../components/CityMap";
import { HowButton } from "../components/LiveCalc";
import { Card, PageHeader, ShareBar, SummaryStrip } from "../components/Layout";
import { ErrorNote, Skel } from "../components/States";
import { api, type ZoneEquity } from "../lib/api";
import { int, pct } from "../lib/format";
import { useUI } from "../lib/store";

const W = 520, H = 340, PL = 48, PR = 20, PT = 20, PB = 44;

function Scatter({ zones }: { zones: ZoneEquity[] }) {
  const xs = zones.map((z) => z.reports_per_100_assets);
  const ys = zones.map((z) => z.mean_priority);
  const xMax = Math.max(...xs) * 1.12, yMin = Math.min(...ys) * 0.9, yMax = Math.max(...ys) * 1.06;
  const x = (v: number) => PL + (v / xMax) * (W - PL - PR);
  const y = (v: number) => PT + (1 - (v - yMin) / (yMax - yMin)) * (H - PT - PB);
  const xt = niceTicks(0, xMax, 5), yt = niceTicks(yMin, yMax, 4);
  const midX = x(median(xs)), midY = y(median(ys));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img"
      aria-label={`Zones by complaints and risk. Silent: ${zones.filter((z) => z.silent).map((z) => z.name).join(", ") || "none"}.`}>
      <defs>
        <pattern id="hatch-svg" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="6" height="6" fill="#F6F7F9" /><line x1="0" y1="0" x2="0" y2="6" stroke="#9C8F6A" strokeWidth="2" />
        </pattern>
      </defs>
      <rect x={PL} y={PT} width={midX - PL} height={midY - PT} fill="url(#hatch-svg)" opacity={0.35} />
      <text x={PL + 6} y={PT + 13} fontSize={10.5} fill="#4E4630">High risk, few complaints</text>
      <text x={W - PR - 6} y={H - PB - 6} fontSize={10.5} fill="var(--color-muted)" textAnchor="end">Low risk, many complaints</text>
      {yt.map((t) => (
        <g key={t}>
          <line x1={PL} x2={W - PR} y1={y(t)} y2={y(t)} stroke="var(--color-rule)" />
          <text x={PL - 6} y={y(t) + 3.5} fontSize={10} textAnchor="end" fill="var(--color-muted)" className="num">{t.toFixed(1)}</text>
        </g>
      ))}
      {xt.map((t) => (
        <text key={t} x={x(t)} y={H - PB + 15} fontSize={10} textAnchor="middle" fill="var(--color-muted)" className="num">{t}</text>
      ))}
      <line x1={PL} x2={W - PR} y1={H - PB} y2={H - PB} stroke="var(--color-ink)" />
      <line x1={midX} x2={midX} y1={PT} y2={H - PB} stroke="var(--color-rule-2)" strokeDasharray="3 3" />
      <line x1={PL} x2={W - PR} y1={midY} y2={midY} stroke="var(--color-rule-2)" strokeDasharray="3 3" />
      <text x={(PL + W - PR) / 2} y={H - 8} fontSize={11} textAnchor="middle" fill="var(--color-ink-2)">Citizen reports per 100 assets, last 60 days</text>
      <text transform={`translate(13 ${(PT + H - PB) / 2}) rotate(-90)`} fontSize={11} textAnchor="middle" fill="var(--color-ink-2)">Mean structural risk (PoF × CoF)</text>
      {placeLabels(zones, x, y).map(({ z, cx, cy, lx, ly, right }) => (
        <g key={z.id}>
          {z.silent && <circle cx={cx} cy={cy} r={11} fill="none" stroke="#6B5F3F" strokeWidth={1.5} />}
          <circle cx={cx} cy={cy} r={5} fill={z.silent ? "#111A24" : "#F6F7F9"} stroke="#111A24" strokeWidth={1.4} />
          <text x={lx} y={ly} fontSize={z.silent ? 12 : 11} fontWeight={z.silent ? 600 : 400}
            textAnchor={right ? "start" : "end"} fill="var(--color-ink)">
            {z.name}{z.silent ? `, Q ${z.Q.toFixed(2)}` : ""}
          </text>
        </g>
      ))}
    </svg>
  );
}

/** Put each label beside its point. If it would overlap a label or a point already placed,
 *  try the other side, then nudge up or down in small steps, keeping it next to its own point. */
function placeLabels(zones: ZoneEquity[], x: (v: number) => number, y: (v: number) => number) {
  const boxes: { x0: number; x1: number; y0: number; y1: number }[] = zones.map((z) => {
    const cx = x(z.reports_per_100_assets), cy = y(z.mean_priority);
    return { x0: cx - 7, x1: cx + 7, y0: cy - 7, y1: cy + 7 };
  });
  const hit = (b: { x0: number; x1: number; y0: number; y1: number }) =>
    boxes.some((o) => o.x0 < b.x1 && b.x0 < o.x1 && o.y0 < b.y1 && b.y0 < o.y1) ||
    b.x0 < PL || b.x1 > W - PR || b.y0 < PT || b.y1 > H - PB;
  return [...zones].sort((a, b) => Number(b.silent) - Number(a.silent) || b.mean_priority - a.mean_priority).map((z) => {
    const cx = x(z.reports_per_100_assets), cy = y(z.mean_priority);
    const text = z.name + (z.silent ? `, Q ${z.Q.toFixed(2)}` : "");
    const w = text.length * (z.silent ? 6.8 : 6.2), h = 12;
    const prefer = cx < W - 140 ? [true, false] : [false, true];
    let best = { lx: cx + 12, ly: cy + 4, right: true };
    search:
    for (const dy of [0, -11, 11, -20, 20, -29, 29]) {
      for (const right of prefer) {
        const lx = cx + (right ? 12 : -12);
        const b = { x0: right ? lx : lx - w, x1: right ? lx + w : lx, y0: cy + dy - h / 2 - 1, y1: cy + dy + h / 2 - 1 };
        if (!hit(b)) { best = { lx, ly: cy + dy + 4, right }; boxes.push(b); break search; }
      }
    }
    return { z, cx, cy, ...best };
  });
}

function median(v: number[]) { const s = [...v].sort((a, b) => a - b); return (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2; }
function niceTicks(lo: number, hi: number, n: number) {
  const step0 = (hi - lo) / n, mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= step0)!;
  const out = [];
  for (let t = Math.ceil(lo / step) * step; t <= hi; t += step) out.push(+t.toFixed(6));
  return out;
}

export function EquityPage() {
  const eq = useQuery({ queryKey: ["equity"], queryFn: api.equity });
  const wardAnalysis = useQuery({ queryKey: ["m1-wards"], queryFn: api.wardEquityAnalysis });
  const { fly } = useUI();
  const [how, setHow] = useState(false);
  const silent = eq.data?.zones.filter((z) => z.silent) ?? [];
  const top = eq.data ? [...eq.data.zones].sort((a, b) => b.Q - a.Q)[0] : undefined;
  return (
    <div className="w-full max-w-7xl mx-auto px-8 py-8 flex flex-col gap-8">
      <PageHeader title="Who is not being heard"
        sub="Zones whose infrastructure risk is high but whose citizens file few complaints get an equity boost in the queue">
        <HowButton label="How silent wards are found" onClick={() => setHow(true)} />
      </PageHeader>
      <EquityCalc open={how} onClose={() => setHow(false)} />
      {eq.data ? (
        <SummaryStrip label="Equity figures" items={[
          {
            label: "Silent wards",
            value: int(silent.length),
            aside: silent.length ? silent.map((z) => z.name).join(", ") : "none",
            note: `Risk percentile exceeds complaint percentile by more than ${eq.data.threshold}`,
          },
          {
            label: "Largest gap",
            value: top ? `Q ${top.Q.toFixed(2)}` : "n/a",
            aside: top?.name,
            bar: top ? <ShareBar share={top.Q} /> : undefined,
            note: "1.00 means the riskiest zone files the fewest complaints",
          },
          {
            label: "Equity boost",
            value: "up to ×1.25",
            aside: "per asset",
            note: <>Every asset in a zone is lifted by 1 + w<sub>q</sub>·Q, capped so it never outweighs condition</>,
          },
        ]} />
      ) : eq.isLoading ? <Skel h={124} /> : null}

      <div className="grid grid-cols-12 gap-6 items-start">
        <div className="col-span-7 flex flex-col gap-6">
          <Card title="Complaints against risk, by zone" aside="last 60 days">
            <div className="px-5 pt-4">
              {eq.isLoading ? <Skel h={40} /> : silent.length ? (
                <p className="text-sm text-ink-2">
                  {silent.map((z) => z.name).join(" and ")} {silent.length === 1 ? "has" : "have"} the{" "}
                  {silent[0].risk_pct === 1 ? "highest" : "high"} infrastructure risk but{" "}
                  {silent[0].complaint_pct === 0 ? "the fewest" : "few"} complaints.{" "}
                  {silent.length === 1 ? "Its" : "Their"} assets get an equity boost in the queue, so quiet streets are not left behind.
                </p>
              ) : <p className="text-sm text-ink-2">No zone currently reports much less than its risk suggests.</p>}
            </div>
            <div className="px-3 py-3">
              {eq.isError ? <ErrorNote error={eq.error} onRetry={() => eq.refetch()} /> : eq.data ? <Scatter zones={eq.data.zones} /> : <Skel h={300} />}
            </div>
          </Card>
          {eq.data && (
            <Card title="Zones" aside="select a zone to find it on the map">
              <table className="w-full text-sm">
                <thead className="bg-paper">
                  <tr className="text-xs text-muted text-left border-b border-rule">
                    <th className="font-medium py-2 px-4">Zone</th>
                    <th className="font-medium py-2 px-2 text-right">Assets</th>
                    <th className="font-medium py-2 px-2 text-right">Reports</th>
                    <th className="font-medium py-2 px-2 text-right">Risk pct.</th>
                    <th className="font-medium py-2 px-2 text-right">Complaint pct.</th>
                    <th className="font-medium py-2 px-4 text-right">Q</th>
                  </tr>
                </thead>
                <tbody>
                  {[...eq.data.zones].sort((a, b) => b.Q - a.Q || b.risk_pct - a.risk_pct).map((z) => (
                    <tr key={z.id} className={`border-b border-rule last:border-b-0 hover:bg-paper-2 transition-colors duration-100 ${z.Q === 0 ? "text-muted" : ""}`}>
                      <td className="py-2 px-4">
                        <button className="flex items-center gap-2 hover:underline underline-offset-2" onClick={() => {
                          const c = ZONE_CENTRE[z.id]; if (c) fly(c, 14.8);
                        }}>
                          {z.silent ? <span className="inline-block w-3 h-3 hatch border border-[#6B5F3F]" aria-label="silent ward" /> : <span className="inline-block w-3 h-3" />}
                          <span className={z.silent ? "font-semibold" : ""}>{z.name}</span>
                        </button>
                      </td>
                      <td className="py-2 px-2 num text-right">{int(z.assets)}</td>
                      <td className="py-2 px-2 num text-right">{int(z.reports)}</td>
                      <td className="py-2 px-2 num text-right">{pct(z.risk_pct)}</td>
                      <td className="py-2 px-2 num text-right">{pct(z.complaint_pct)}</td>
                      <td className="py-2 px-4 num text-right font-medium">{z.Q.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="text-xs text-muted px-4 py-3 border-t border-rule">{eq.data.method}. Percentiles rank the eight demo zones against each other.</p>
            </Card>
          )}
          {wardAnalysis.data && (
            <Card title="Field inspection recommendations">
              <p className="px-4 pt-3 text-xs text-muted">{wardAnalysis.data.disclaimer}</p>
              <ul className="px-4 py-3 flex flex-col gap-2">
                {wardAnalysis.data.wards
                  .filter((w) => w.classification === "POTENTIAL_SILENT_WARD" || w.classification === "MONITOR")
                  .map((w) => (
                    <li key={w.ward_id} className="border border-rule rounded-md p-3 text-xs">
                      <div className="flex items-center justify-between gap-3">
                        <span className="font-semibold text-sm">{w.ward_name}</span>
                        <span className="num text-muted">Gap {w.silent_ward_gap > 0 ? `+${w.silent_ward_gap.toFixed(1)}` : w.silent_ward_gap.toFixed(1)} · {w.classification}</span>
                      </div>
                      <p className="text-ink-2 mt-1">{w.inspection_recommendation}</p>
                    </li>
                  ))}
              </ul>
            </Card>
          )}
        </div>
        <div className="col-span-5 sticky top-6 h-[calc(100vh-6.5rem)] min-h-[480px] relative border border-rule rounded-md overflow-hidden">
          <CityMap mode="equity" className="absolute inset-0" />
          <div className="absolute left-2 bottom-2 right-14 bg-card/95 border border-rule rounded-md px-2.5 py-1.5 text-xs flex items-center gap-2">
            <span className="inline-block w-5 h-3.5 shrink-0 hatch border border-[#6B5F3F]" /> Silent ward: risk percentile exceeds complaint percentile by more than {eq.data?.threshold ?? 0.25}
          </div>
        </div>
      </div>
    </div>
  );
}

const ZONE_CENTRE: Record<string, [number, number]> = {
  "Z-PUM": [74.866, 12.8705], "Z-KAN": [74.856, 12.872], "Z-HAM": [74.843, 12.869], "Z-KOD": [74.845, 12.88],
  "Z-KUD": [74.8335, 12.8775], "Z-URW": [74.837, 12.8925], "Z-BIK": [74.861, 12.8875], "Z-KOT": [74.842, 12.9035],
};
