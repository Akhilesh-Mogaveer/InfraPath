import { useQuery } from "@tanstack/react-query";
import { AnimatePresence } from "framer-motion";
import { useCallback, useEffect, useState } from "react";
import { AssetPanel } from "../components/AssetPanel";
import { KeyFigures, RainBanner } from "../components/Briefing.parts";
import { CityMap } from "../components/CityMap";
import { ContribLegend } from "../components/ContribBar";
import { Queue } from "../components/Queue";
import { ErrorNote } from "../components/States";
import { api, type AssetType, type QueuePage, type QueueItem } from "../lib/api";
import { RISK_COLORS, RISK_LABELS, int } from "../lib/format";
import { useUI } from "../lib/store";

export function Briefing() {
  const summary = useQuery({ queryKey: ["summary"], queryFn: api.summary });
  const [type, setType] = useState<AssetType | null>(null);
  const [escalated, setEscalated] = useState(false);
  const queue = useQuery({
    queryKey: ["queue", 20, type, escalated],
    queryFn: () => api.queue(20, undefined, { type, escalated }),
    placeholderData: (prev) => prev,
  });
  const { selected, select, fly } = useUI();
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
    <div className="flex flex-col h-full min-h-0">
      <RainBanner s={summary.data} viewing={escalated} onView={() => { setEscalated((v) => !v); setType(null); }} />
      <KeyFigures s={summary.data} loading={summary.isLoading} />
      <div className="relative flex-1 min-h-0 grid grid-cols-[1fr_minmax(420px,34%)]">
        <div className="relative min-h-0 overflow-hidden">
          <CityMap className="absolute inset-0" onAssetClick={openById} />
          <MapLegend />
          {/* The panel overlays the map, never the queue, so the ranking stays in view. */}
          <AnimatePresence>{selected && <AssetPanel key={selected} id={selected} onClose={() => select(null)} />}</AnimatePresence>
        </div>
        <section aria-labelledby="queue-h" className="relative min-h-0 flex flex-col border-l border-rule bg-paper">
          <div className="px-4 pt-3 pb-2 border-b border-rule">
            <div className="flex items-baseline justify-between">
              <h1 id="queue-h" className="text-md font-semibold">Maintenance queue</h1>
              <span className="text-xs text-muted num">
                {queue.data ? <>{queue.data.total > 20 ? `top 20 of ${int(queue.data.total)}` : int(queue.data.total)}
                  {(type || escalated) && <> of {int(queue.data.queue_size)}</>} · weights v{queue.data.weights_version}</> : "\u00a0"}
              </span>
            </div>
            <TypeChips page={queue.data} type={type} onType={setType} escalated={escalated}
              rain={!!rainActive} onEscalated={setEscalated} />
            <ContribLegend className="mt-2" />
          </div>
          <div className="flex-1 overflow-y-auto">
            {queue.isError ? (
              <div className="p-4"><ErrorNote error={queue.error} onRetry={() => queue.refetch()} /></div>
            ) : (
              <Queue items={queue.data?.items} loading={queue.isLoading} selected={selected} onOpen={open} />
            )}
          </div>
          <p className="px-4 py-1.5 border-t border-rule text-2xs text-muted">↑ ↓ to move, Enter to open, Esc to close</p>
        </section>
      </div>
    </div>
  );
}

const TYPE_CHIPS: { t: AssetType; label: string }[] = [
  { t: "road", label: "Roads" }, { t: "drain", label: "Drains" }, { t: "streetlight", label: "Streetlights" },
  { t: "water", label: "Water lines" }, { t: "building", label: "Buildings" },
];

/** Filter the queue by asset type; ranks stay city-wide so a filtered row still shows its true place. */
function TypeChips({ page, type, onType, escalated, rain, onEscalated }: {
  page?: QueuePage; type: AssetType | null; onType: (t: AssetType | null) => void;
  escalated: boolean; rain: boolean; onEscalated: (v: boolean) => void;
}) {
  const counts = page?.type_counts;
  const all = counts ? Object.values(counts).reduce((a, b) => a + b, 0) : undefined;
  const chip = (on: boolean) => `px-2 py-0.5 rounded-[5px] border text-xs whitespace-nowrap disabled:opacity-40 ${
    on ? "bg-ink text-paper border-ink" : "bg-card border-rule-2 text-ink-2 hover:border-ink-2"}`;
  return (
    <div role="group" aria-label="Filter the queue by asset type" className="flex flex-wrap gap-1.5 mt-2">
      <button type="button" aria-pressed={type === null} className={chip(type === null)} onClick={() => onType(null)}>
        All {all != null && <span className="num opacity-70">{int(all)}</span>}
      </button>
      {TYPE_CHIPS.map(({ t, label }) => (
        <button key={t} type="button" aria-pressed={type === t} className={chip(type === t)}
          onClick={() => onType(type === t ? null : t)} disabled={counts?.[t] === 0}>
          {label} {counts && <span className="num opacity-70">{int(counts[t])}</span>}
        </button>
      ))}
      {rain && (
        <button type="button" aria-pressed={escalated} onClick={() => onEscalated(!escalated)}
          className={`${chip(escalated)} ${escalated ? "" : "border-f-monsoon"}`}>
          Escalated by rain {page && <span className="num opacity-70">{int(page.escalated_total)}</span>}
        </button>
      )}
    </div>
  );
}

function MapLegend() {
  return (
    <div className="absolute left-3 bottom-3 bg-card/95 border border-rule rounded-md px-3 py-2 text-2xs text-ink-2 flex flex-col gap-1.5">
      <div className="flex items-center gap-2">
        <span>Risk</span>
        {RISK_COLORS.map((c, i) => (
          <span key={c} className="flex items-center gap-1">
            <span className="inline-block w-3 h-1.5" style={{ background: c }} />
            {RISK_LABELS[i]}
          </span>
        ))}
      </div>
      <div className="flex items-center gap-3">
        <span className="flex items-center gap-1"><span className="inline-block w-3.5 h-2.5 hatch border border-[#6B5F3F]" />Silent ward</span>
        <span className="flex items-center gap-1"><span className="inline-block w-3.5 h-2.5 bg-[#7FA6BE]/35" />Flood-prone</span>
        <span className="flex items-center gap-1"><span className="inline-block w-3.5 h-0.5 bg-[#C2BDB0]" />Not in queue</span>
      </div>
    </div>
  );
}
