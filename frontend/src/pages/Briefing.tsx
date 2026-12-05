import { useQuery } from "@tanstack/react-query";
import { AnimatePresence } from "framer-motion";
import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { AssetPanel } from "../components/AssetPanel";
import { RainBanner } from "../components/Briefing.parts";
import { ScoreCalc } from "../components/Calcs";
import { Lead, PageHeader, SummaryStrip } from "../components/Layout";
import { CityMap } from "../components/CityMap";
import { Queue, QueueHead } from "../components/Queue";
import { ErrorNote, Skel } from "../components/States";
import { api, type AssetType, type QueuePage, type QueueItem, type Summary } from "../lib/api";
import { RISK_COLORS, RISK_LABELS, crewDays, inr, int } from "../lib/format";
import { useUI } from "../lib/store";

export function Briefing() {
  const summary = useQuery({ queryKey: ["summary"], queryFn: api.summary });
  const [type, setType] = useState<AssetType | null>(null);
  const [escalated, setEscalated] = useState(false);
  // a short list by default; the rest of the top 20 is one click away
  const [more, setMore] = useState(false);
  const queue = useQuery({
    queryKey: ["queue", 20, type, escalated],
    queryFn: () => api.queue(20, undefined, { type, escalated }),
    placeholderData: (prev) => prev,
  });
  // the city-wide first job, whatever the filters show
  const first = useQuery({ queryKey: ["queue", 1], queryFn: () => api.queue(1) });
  const top = first.data?.items[0];
  const [how, setHow] = useState(false);
  const { selected, select, fly } = useUI();
  // Header menu deep links: ?asset=D-14 opens an asset, ?view=escalated and ?type=drain filter the queue.
  const [params] = useSearchParams();
  useEffect(() => {
    const t = params.get("type") as AssetType | null;
    setType(t);
    setEscalated(params.get("view") === "escalated");
    const a = params.get("asset");
    if (a) select(a);
  }, [params, select]);
  // The escalated view only means something while heavy rain is forecast.
  const rainActive = summary.data?.rain.active;
  useEffect(() => { if (rainActive === false) setEscalated(false); }, [rainActive]);

  const open = useCallback((q: Pick<QueueItem, "asset_id" | "lonlat">) => {
    select(q.asset_id);
    fly(q.lonlat);
  }, [select, fly]);
  const openById = useCallback((id: string) => {
    select(id);
  }, [select]);

  return (
    <div className="flex flex-col min-h-full">
      <RainBanner s={summary.data} viewing={escalated} onView={() => { setEscalated((v) => !v); setType(null); }} />
      <div className="w-full max-w-7xl mx-auto px-8 py-7 flex flex-col gap-6">
        <PageHeader title="Priority briefing"
          sub={<>Every asset needing work in the Mangaluru demo zones, ranked by Priority index{queue.data && <>, policy v{queue.data.weights_version}</>}</>}>
          <Filters page={queue.data} type={type} onType={setType} escalated={escalated}
            rain={!!rainActive} onEscalated={setEscalated} />
        </PageHeader>
        <div className="grid grid-cols-12 gap-6 items-start">
          <div className="col-span-7 flex flex-col gap-6 min-w-0">
          <Lead loading={first.isLoading} name={top?.name} reason={top?.reason} index={top?.index} rc={top?.risk_class}
            facts={top ? [{ label: "Queue rank", value: `1 of ${int(first.data!.queue_size)}` }, { label: "Cost", value: inr(top.cost_inr) },
              { label: "Crew time", value: crewDays(top.crew_days) }, { label: "Zone", value: top.zone_name },
              ...(top.override ? [{ label: "Override", value: `Moved up, ${top.override.id}` }] : []),
              ...(top.escalated ? [{ label: "Forecast", value: "Raised by rain" }] : [])] : []}
            onOpen={top ? () => open(top) : undefined} onHow={top ? () => setHow(true) : undefined} />
          {top && <ScoreCalc id={top.asset_id} open={how} onClose={() => setHow(false)} />}
          <BriefingFigures s={summary.data} />
          <section aria-labelledby="queue-h" className="border border-rule rounded-lg bg-card overflow-hidden">
            <div className="px-4 py-3 border-b border-rule flex items-baseline justify-between gap-3">
              <h2 id="queue-h" className="text-[15px] leading-[22px] font-semibold">Maintenance queue</h2>
              <span className="text-[13px] text-muted num">
                {queue.data ? <>{`top ${more ? Math.min(20, queue.data.items.length) : Math.min(SHORT, queue.data.items.length)} of ${int(queue.data.total)}`}
                  {(type || escalated) && <> of {int(queue.data.queue_size)}</>}</> : "\u00a0"}
              </span>
            </div>
            <QueueHead />
            {queue.isError ? (
              <div className="p-4"><ErrorNote error={queue.error} onRetry={() => queue.refetch()} /></div>
            ) : (
              <>
                <Queue items={more ? queue.data?.items : queue.data?.items.slice(0, SHORT)} loading={queue.isLoading} selected={selected} onOpen={open} />
                {(queue.data?.items.length ?? 0) > SHORT && (
                  <button type="button" onClick={() => setMore((m) => !m)} aria-expanded={more}
                    className="w-full px-4 py-2.5 text-sm font-medium text-accent hover:bg-paper-2 text-left">
                    {more ? "Show fewer jobs" : `Show more jobs (top ${queue.data!.items.length})`}
                  </button>
                )}
              </>
            )}
          </section>
          </div>
          {/* Map and inspection panel stay in view while the queue scrolls. */}
          <div className="col-span-5 sticky top-6 h-[calc(100vh-6.5rem)] min-h-[520px] flex flex-col gap-4">
            <div className={`relative rounded-lg border border-rule overflow-hidden ${selected ? "h-56 shrink-0" : "flex-1"}`}>
              <CityMap className="absolute inset-0" onAssetClick={openById} />
              {!selected && <MapLegend />}
            </div>
            <AnimatePresence mode="wait">{selected && <AssetPanel key={selected} id={selected} onClose={() => select(null)} />}</AnimatePresence>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Three figures: citizen evidence, the risk profile of the queue, and the monsoon outlook. */
function BriefingFigures({ s }: { s?: Summary }) {
  const scores = useQuery({ queryKey: ["map-scores"], queryFn: api.mapScores });
  if (!s) return <Skel h={124} />;
  const counts = [0, 0, 0, 0, 0];
  for (const id of scores.data?.in_queue ?? []) {
    const sc = scores.data?.scores[id];
    if (sc) counts[sc[1]] += 1;
  }
  const inQueue = counts.reduce((a, b) => a + b, 0);
  const r = s.rain;
  const silent = s.silent_wards;
  return (
    <SummaryStrip label="Key figures" items={[
      {
        label: "Citizen evidence",
        value: int(s.open_cases),
        aside: "open cases",
        note: silent.length
          ? `${silent.length} silent ward${silent.length === 1 ? "" : "s"}: ${silent.map((z) => z.name).join(", ")}`
          : "No silent wards",
      },
      {
        label: "Queue risk profile",
        value: `${int(s.queue_size)} jobs`,
        aside: `${int(counts[4])} severe · ${int(counts[3])} high`,
        bar: (
          <div className="w-full h-1.5 rounded-full overflow-hidden flex bg-paper-2" aria-label="Jobs in the queue by risk class">
            {inQueue > 0 && [4, 3, 2, 1, 0].map((c) => (
              <div key={c} className="h-full" title={`${RISK_LABELS[c]}: ${counts[c]}`}
                style={{ width: `${(counts[c] / inQueue) * 100}%`, background: RISK_COLORS[c] }} />
            ))}
          </div>
        ),
        note: `${int(s.high_risk_assets)} High or Severe of ${int(s.assets_total)} assets`,
      },
      r.active
        ? {
            label: r.source === "simulated" ? "Monsoon outlook, simulated" : "Monsoon outlook",
            value: `${int(s.escalated)} escalated`,
            aside: `${r.max_mm.toFixed(0)} mm ${r.max_day?.slice(0, 3) ?? ""}`,
            note: `${int(s.drains_escalated)} drains and ${int(s.roads_escalated)} roads moved up`,
          }
        : {
            label: "Monsoon outlook",
            value: `${r.max_mm.toFixed(0)} mm`,
            aside: "most in the next 3 days",
            note: `Escalation starts at ${r.threshold.toFixed(0)} mm/day`,
          },
    ]} />
  );
}

/** Rows shown before "Show more jobs". */
const SHORT = 4;

const TYPES: { t: AssetType; label: string }[] = [
  { t: "road", label: "Roads" }, { t: "drain", label: "Drains" }, { t: "streetlight", label: "Streetlights" },
  { t: "water", label: "Water lines" }, { t: "building", label: "Buildings" },
];

/** Asset type select and the rain toggle. Ranks stay city-wide, so a filtered row still shows its true place. */
function Filters({ page, type, onType, escalated, rain, onEscalated }: {
  page?: QueuePage; type: AssetType | null; onType: (t: AssetType | null) => void;
  escalated: boolean; rain: boolean; onEscalated: (v: boolean) => void;
}) {
  const counts = page?.type_counts;
  const all = counts ? Object.values(counts).reduce((a, b) => a + b, 0) : undefined;
  return (
    <>
      <label htmlFor="type-filter" className="text-xs text-muted">Asset type</label>
      <select id="type-filter" value={type ?? ""} onChange={(e) => onType((e.target.value || null) as AssetType | null)}
        className="pl-3 pr-8 py-1.5 border border-rule rounded-md bg-card text-sm num focus:border-accent">
        <option value="">All types{all != null ? ` · ${int(all)}` : ""}</option>
        {TYPES.map(({ t, label }) => (
          <option key={t} value={t} disabled={counts?.[t] === 0}>{label}{counts ? ` · ${int(counts[t])}` : ""}</option>
        ))}
      </select>
      {rain && (
        <button type="button" aria-pressed={escalated} onClick={() => onEscalated(!escalated)}
          className={`px-3 py-1.5 rounded-md border text-sm whitespace-nowrap transition-colors duration-100 ${escalated ? "bg-accent text-white border-accent" : "bg-card border-rule text-ink-2 hover:border-rule-2"}`}>
          Escalated by rain {page && <span className="num opacity-75">{int(page.escalated_total)}</span>}
        </button>
      )}
    </>
  );
}

function MapLegend() {
  // open by default on wide screens; on small screens it folds to one button
  const [open, setOpen] = useState(() => typeof window === "undefined" || window.innerWidth >= 768);
  return (
    <div className="absolute left-3 bottom-3 bg-card/95 border border-rule rounded-md text-2xs text-ink-2">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
        className="md:hidden px-2.5 py-1.5 font-medium text-ink">{open ? "Hide legend" : "Legend"}</button>
      <div className={`${open ? "flex" : "hidden"} md:flex flex-col gap-1 px-3 py-2`}>
        <div className="flex items-center gap-2">
          {RISK_COLORS.map((c, i) => (
            <span key={c} className="flex items-center gap-1">
              <span className="inline-block w-3 h-1.5" style={{ background: c }} />
              {RISK_LABELS[i]}
            </span>
          ))}
        </div>
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-1"><span className="inline-block w-3.5 h-2.5 hatch border border-[#6B5F3F]" />Silent ward</span>
          <span className="flex items-center gap-1"><span className="inline-block w-3.5 h-2.5 bg-[#7FA6BE]/25" />Flood-prone</span>
        </div>
      </div>
    </div>
  );
}
