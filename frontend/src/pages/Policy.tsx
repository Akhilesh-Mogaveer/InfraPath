import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Queue } from "../components/Queue";
import { ErrorNote, Skel } from "../components/States";
import { api, type PolicyPreview, type Weights } from "../lib/api";
import { dateTime } from "../lib/format";
import { roleLabel, useUI } from "../lib/store";

const W_ = (s: string) => <>w<sub>{s}</sub></>;
const SLIDERS: { key: keyof Weights; label: string; help: React.ReactNode; max: number; step: number; min?: number; unit?: string }[] = [
  { key: "safety", label: "Safety", help: "Weight of hospitals, schools and markets within 200 m in the consequence score.", max: 3, step: 0.1 },
  { key: "flood", label: "Flood risk", help: <>{W_("d")}: how much a heavy-rain forecast and delay risk lift an asset.</>, max: 3, step: 0.1 },
  { key: "evidence", label: "Citizen evidence", help: <>{W_("e")}: how much corroborated, trusted reports lift an asset.</>, max: 3, step: 0.1 },
  { key: "equity", label: "Equity", help: <>{W_("q")}: boost for zones whose risk outruns their complaints, capped at ×1.25.</>, max: 3, step: 0.1 },
  { key: "cost_efficiency", label: "Cost-efficiency", help: "Preference for cheaper jobs when the work package is optimised. 0 means risk removed only.", max: 1, step: 0.05 },
  { key: "rain_threshold_mm", label: "Heavy-rain threshold", min: 10, max: 60, step: 1, unit: "mm/day",
    help: "A zone's drains and low-lying roads are escalated when any day in its 3-day forecast reaches this much rain." },
];

const WEIGHT_LABEL: Record<string, string> = { safety: "safety", flood: "flood risk", evidence: "evidence", equity: "equity", cost_efficiency: "cost-efficiency", rain_threshold_mm: "rain threshold (mm)" };
const fmtW = (s: (typeof SLIDERS)[number], v: number) => (s.unit ? `${v.toFixed(0)} ${s.unit}` : v.toFixed(2));

export function PolicyPage() {
  const qc = useQueryClient();
  const role = useUI((s) => s.role);
  const policy = useQuery({ queryKey: ["policy"], queryFn: api.policy });
  const queue = useQuery({ queryKey: ["queue", 12], queryFn: () => api.queue(12) });
  const ledger = useQuery({ queryKey: ["overrides"], queryFn: api.overrides });
  const [w, setW] = useState<Weights | null>(null);
  const [note, setNote] = useState("");
  useEffect(() => { if (policy.data && !w) setW(policy.data.weights); }, [policy.data, w]);

  const save = useMutation({
    mutationFn: () => api.savePolicy({ ...(w as Weights), author: roleLabel[role], note }),
    onSuccess: (p) => { setW(p.weights); setNote(""); qc.invalidateQueries(); },
  });
  const dirty = !!(w && policy.data && SLIDERS.some((s) => Math.abs(w[s.key] - policy.data!.weights[s.key]) > 1e-9));

  // Live preview: how many jobs would change rank, before anything is saved.
  const [preview, setPreview] = useState<PolicyPreview | null>(null);
  useEffect(() => {
    if (!dirty || !w) { setPreview(null); return; }
    let live = true;
    const t = setTimeout(() => { api.previewPolicy(w).then((r) => { if (live) setPreview(r); }).catch(() => {}); }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [w, dirty]);

  return (
    <div className="h-full grid grid-cols-[340px_minmax(380px,1fr)_minmax(0,1.25fr)] min-h-0">
      <aside className="border-r border-rule p-5 overflow-y-auto">
        <h1 className="text-lg font-semibold">Policy weights</h1>
        <p className="text-sm text-ink-2 mt-1">
          Saving creates a new version. The queue re-ranks at once, and every package and PDF records the version it used.
        </p>
        {!w ? <div className="mt-5 flex flex-col gap-4">{SLIDERS.map((s) => <Skel key={s.key} h={44} />)}</div> : (
          <form className="mt-5 flex flex-col gap-5" onSubmit={(e) => { e.preventDefault(); if (dirty) save.mutate(); }}>
            {SLIDERS.map((s) => (
              <div key={s.key}>
                <div className="flex items-baseline justify-between">
                  <label htmlFor={`w-${s.key}`} className="text-sm font-medium">{s.label}</label>
                  <span className="num text-sm">
                    {fmtW(s, w[s.key])}
                    {policy.data && Math.abs(w[s.key] - policy.data.weights[s.key]) > 1e-9 &&
                      <span className="text-muted"> (was {fmtW(s, policy.data.weights[s.key])})</span>}
                  </span>
                </div>
                <input id={`w-${s.key}`} type="range" min={s.min ?? 0} max={s.max} step={s.step} value={w[s.key]}
                  onChange={(e) => setW({ ...w, [s.key]: +e.target.value })} className="w-full mt-1" aria-describedby={`h-${s.key}`} />
                <p id={`h-${s.key}`} className="text-xs text-muted">{s.help}</p>
              </div>
            ))}
            <div>
              <label htmlFor="pnote" className="text-sm block mb-1">Note for the record <span className="text-muted">(optional)</span></label>
              <input id="pnote" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300}
                placeholder="For example: pre-monsoon review" className="w-full px-2 py-1.5 border border-rule-2 rounded-sm bg-card text-sm" />
            </div>
            {dirty && (
              <div role="status" aria-live="polite" className="border border-rule-2 rounded-sm bg-card px-3 py-2 text-sm">
                {preview ? (
                  <>
                    <p><span className="num font-semibold">{preview.changed}</span> job{preview.changed === 1 ? "" : "s"} change rank
                      {preview.top20_changed > 0 && <>, <span className="num">{preview.top20_changed}</span> of them in the top 20</>}.</p>
                    {preview.moves.length > 0 && (
                      <ul className="mt-1 text-xs text-ink-2 num">
                        {preview.moves.slice(0, 4).map((m) => (
                          <li key={m.asset_id} className="truncate">{m.asset_id}: {m.from} → {m.to ?? "out"}</li>
                        ))}
                      </ul>
                    )}
                  </>
                ) : <span className="text-muted">Working out the rank changes…</span>}
              </div>
            )}
            {save.isError && <p role="alert" className="text-sm text-warn">{(save.error as Error).message}</p>}
            <div className="flex items-center gap-3">
              <button disabled={!dirty || save.isPending} className="px-3 py-2 rounded-sm bg-ink text-paper text-sm font-medium disabled:opacity-40">
                {save.isPending ? "Saving…" : `Save as v${(policy.data?.version ?? 0) + 1}`}
              </button>
              {dirty && <button type="button" onClick={() => setW(policy.data!.weights)} className="text-sm text-ink-2 underline underline-offset-2">Discard changes</button>}
            </div>
            <p className="text-xs text-muted">Saved as {roleLabel[role]}. Switch role in the header to save as someone else.</p>
          </form>
        )}
      </aside>

      <section className="border-r border-rule flex flex-col min-h-0" aria-labelledby="pq-h">
        <div className="px-4 py-3 border-b border-rule flex items-baseline justify-between">
          <h2 id="pq-h" className="text-md font-semibold">Queue under v{policy.data?.version ?? "…"}</h2>
          <span className="text-xs text-muted">top 12</span>
        </div>
        <div className="flex-1 overflow-y-auto">
          {queue.isError ? <div className="p-4"><ErrorNote error={queue.error} /></div> :
            <Queue items={queue.data?.items} loading={queue.isLoading} selected={null} onOpen={() => {}} />}
        </div>
      </section>

      <section className="overflow-y-auto">
        <div className="px-5 py-4">
          <h2 className="text-md font-semibold">Version history</h2>
          <table className="w-full text-sm mt-2">
            <thead><tr className="text-xs text-muted text-left border-b border-ink">
              <th className="font-medium py-1.5 w-12">Ver.</th><th className="font-medium py-1.5 w-32">When</th>
              <th className="font-medium py-1.5 w-28">By</th><th className="font-medium py-1.5">Change</th></tr></thead>
            <tbody>
              {policy.data?.versions.map((v) => (
                <tr key={v.version} className="border-b border-rule align-top">
                  <td className="py-2 num font-medium">v{v.version}</td>
                  <td className="py-2 num text-ink-2">{dateTime(v.created_at)}</td>
                  <td className="py-2">{v.author}</td>
                  <td className="py-2">
                    {Object.keys(v.diff).length ? (
                      <span className="num">{Object.entries(v.diff).map(([k, [a, b]]) => `${WEIGHT_LABEL[k] ?? k} ${a} → ${b}`).join(", ")}</span>
                    ) : <span className="text-ink-2">{v.note || "Initial policy"}</span>}
                    {v.note && Object.keys(v.diff).length > 0 && <span className="block text-xs text-muted">{v.note}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="px-5 py-4 border-t border-rule">
          <div className="flex items-baseline justify-between">
            <h2 className="text-md font-semibold">Override ledger</h2>
            <span className="text-xs text-muted">append-only</span>
          </div>
          {ledger.isLoading ? <Skel h={80} className="mt-2" /> : ledger.data?.items.length ? (
            <table className="w-full text-sm mt-2">
              <thead><tr className="text-xs text-muted text-left border-b border-ink">
                <th className="font-medium py-1.5 w-8">#</th><th className="font-medium py-1.5">Asset and reason</th>
                <th className="font-medium py-1.5 pr-6 w-24 text-right">Rank</th><th className="font-medium py-1.5 w-44">Approved by</th></tr></thead>
              <tbody>
                {ledger.data.items.map((o) => (
                  <tr key={o.id} className="border-b border-rule align-top">
                    <td className="py-2 num text-muted">{o.id}</td>
                    <td className="py-2">
                      <div className="font-medium">{o.asset_name}</div>
                      <div className="text-ink-2">“{o.reason}”</div>
                      <div className="text-xs text-muted num">{o.author}, {dateTime(o.created_at)}, under weights v{o.weights_version}</div>
                    </td>
                    <td className="py-2 pr-6 num text-right whitespace-nowrap">{o.from_rank} → {o.to_rank}</td>
                    <td className="py-2 text-ink-2">{o.approver}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-sm text-ink-2 mt-2">No overrides yet. To move a job, open it from the Briefing and use “Override rank”. A reason and an approver are required.</p>
          )}
        </div>
      </section>
    </div>
  );
}
