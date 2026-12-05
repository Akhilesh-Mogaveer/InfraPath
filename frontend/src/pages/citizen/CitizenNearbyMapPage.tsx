/** What else is being worked on: the highest-priority open grievances across the city, on a map and in a list. */
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { CityMap, type PackagePin } from "../../components/CityMap";
import { CitizenPortalShell } from "../../components/citizen/CitizenPortalShell";
import { Pill } from "../../components/Ops";
import { ErrorNote, Skel } from "../../components/States";
import { ops } from "../../lib/api";
import { ago } from "../../lib/format";

const RC = { Critical: 4, High: 3, Medium: 2, Low: 1 } as const;

export function CitizenNearbyMapPage() {
  const q = useQuery({ queryKey: ["ops-grievances", "nearby"], queryFn: () => ops.grievances({ limit: 20 }) });
  const [sel, setSel] = useState<string | null>(null);
  const items = (q.data?.items ?? []).filter((g) => g.status !== "Resolved" && g.status !== "Rejected");
  const pins = useMemo<PackagePin[]>(() => items.map((g, i) => ({ id: g.id, n: i + 1, lonlat: g.lonlat, rc: RC[g.priority] })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [items.map((g) => g.id).join()]);

  return (
    <CitizenPortalShell>
      <div className="flex flex-col gap-5">
        <div>
          <h1 className="text-[26px] leading-8 font-bold tracking-[-0.02em]">Nearby</h1>
          <p className="text-sm text-muted mt-1">The open problems the city ranks highest. Your report may already be one of them.</p>
        </div>
        {q.error ? <ErrorNote error={q.error} onRetry={() => q.refetch()} /> : (
          <div className="grid grid-cols-1 md:grid-cols-5 gap-5 items-start">
            <div className="md:col-span-3 border border-rule rounded-lg overflow-hidden bg-card">
              <CityMap mode="planner" pins={pins} onAssetClick={setSel} showSilentLabels={false} className="relative h-[420px]" />
            </div>
            <ul className="md:col-span-2 border border-rule rounded-lg bg-card divide-y divide-rule max-h-[420px] overflow-y-auto">
              {q.isLoading && <li className="p-4"><Skel h={80} /></li>}
              {items.map((g, i) => (
                <li key={g.id} aria-current={sel === g.id || undefined} className={`px-4 py-3 ${sel === g.id ? "bg-accent-soft" : ""}`}>
                  <p className="flex items-center gap-2"><span className="num text-xs text-muted w-4">{i + 1}</span><Pill>{g.status}</Pill></p>
                  <p className="text-sm font-medium mt-1">{g.title}</p>
                  <p className="text-xs text-muted">{g.zone_name}, reported {ago(g.created_at)}</p>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </CitizenPortalShell>
  );
}
