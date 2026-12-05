/** What else is being worked on: the highest-priority open grievances across the city, on a map and in a list. */
import { useQuery } from "@tanstack/react-query";
import { motion, useReducedMotion } from "framer-motion";
import { useEffect, useMemo, useRef, useState } from "react";
import { CityMap, type PackagePin } from "../../components/CityMap";
import { StatusPill } from "../../components/citizen/bits";
import { CitizenPortalShell } from "../../components/citizen/CitizenPortalShell";
import { ErrorNote, Skel } from "../../components/States";
import { ops } from "../../lib/api";
import { agoL, caseTitle, useT } from "../../lib/i18n";

const RC = { Critical: 4, High: 3, Medium: 2, Low: 1 } as const;

export function CitizenNearbyMapPage() {
  const t = useT();
  const reduce = useReducedMotion();
  const q = useQuery({ queryKey: ["ops-grievances", "nearby"], queryFn: () => ops.grievances({ limit: 20 }) });
  const [sel, setSel] = useState<string | null>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const items = (q.data?.items ?? []).filter((g) => g.status !== "Resolved" && g.status !== "Rejected");
  const pins = useMemo<PackagePin[]>(() => items.map((g, i) => ({ id: g.id, n: i + 1, lonlat: g.lonlat, rc: RC[g.priority] })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [items.map((g) => g.id).join()]);
  useEffect(() => {
    if (sel) listRef.current?.querySelector(`[data-id="${sel}"]`)?.scrollIntoView({ block: "nearest", behavior: reduce ? "auto" : "smooth" });
  }, [sel, reduce]);

  return (
    <CitizenPortalShell>
      <div className="flex flex-col gap-5">
        <div>
          <h1 className="text-[26px] leading-8 font-bold tracking-[-0.02em]">{t("nb.title")}</h1>
          <p className="text-sm text-muted mt-1">{t("nb.sub")}</p>
        </div>
        {q.error ? <ErrorNote error={q.error} onRetry={() => q.refetch()} /> : (
          <div className="grid grid-cols-1 md:grid-cols-5 gap-5 items-start">
            <div className="md:col-span-3 border border-rule rounded-lg overflow-hidden bg-card">
              <CityMap mode="planner" pins={pins} onAssetClick={setSel} showSilentLabels={false} className="relative h-[360px] md:h-[440px]" />
            </div>
            <ul ref={listRef} className="md:col-span-2 border border-rule rounded-lg bg-card divide-y divide-rule max-h-[440px] overflow-y-auto">
              {q.isLoading && <li className="p-4"><Skel h={80} /></li>}
              {items.map((g, i) => (
                <motion.li key={g.id} data-id={g.id} initial={reduce ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: reduce ? 0 : Math.min(i, 10) * 0.03 }}>
                  <button type="button" aria-pressed={sel === g.id} onClick={() => setSel(sel === g.id ? null : g.id)}
                    className={`w-full text-left px-4 py-3 flex gap-3 transition-colors ${sel === g.id ? "bg-accent-soft" : "hover:bg-paper"}`}>
                    <span className={`num shrink-0 w-6 h-6 rounded-full grid place-items-center text-[11px] font-bold ${sel === g.id ? "bg-accent text-white" : "bg-paper-2 text-ink-2"}`}>{i + 1}</span>
                    <span className="min-w-0">
                      <StatusPill status={g.status} />
                      <span className="block text-sm font-medium mt-1">{caseTitle(t, g)}</span>
                      <span className="block text-xs text-muted">{t("nb.reported", { zone: g.zone_name, ago: agoL(t, g.created_at) })}</span>
                    </span>
                  </button>
                </motion.li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </CitizenPortalShell>
  );
}
