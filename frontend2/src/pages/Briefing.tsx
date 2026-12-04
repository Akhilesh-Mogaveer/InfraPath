import { useQuery } from "@tanstack/react-query";
import { AnimatePresence } from "framer-motion";
import { useCallback } from "react";
import { AssetPanel } from "../components/AssetPanel";
import { KeyFigures, RainBanner } from "../components/Briefing.parts";
import { CityMap } from "../components/CityMap";
import { ContribLegend } from "../components/ContribBar";
import { Queue } from "../components/Queue";
import { ErrorNote } from "../components/States";
import { api, type QueueItem } from "../lib/api";
import { RISK_COLORS, RISK_LABELS, int } from "../lib/format";
import { useUI } from "../lib/store";

export function Briefing() {
  const summary = useQuery({ queryKey: ["summary"], queryFn: api.summary });
  const queue = useQuery({ queryKey: ["queue", 20], queryFn: () => api.queue(20) });
  const { selected, select, fly } = useUI();

  const open = useCallback((q: Pick<QueueItem, "asset_id" | "lonlat">) => {
    select(q.asset_id);
    fly(q.lonlat);
  }, [select, fly]);
  const openById = useCallback((id: string) => {
    select(id);
  }, [select]);

  return (
    <div className="flex flex-col h-full min-h-0">
      <RainBanner s={summary.data} />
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
                {queue.data ? <>top 20 of {int(queue.data.queue_size)} · weights v{queue.data.weights_version}</> : " "}
              </span>
            </div>
            <ContribLegend className="mt-1.5" />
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
