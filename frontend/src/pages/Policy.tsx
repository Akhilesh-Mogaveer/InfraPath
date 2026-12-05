import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { LedgerCalc } from "../components/Calcs";
import { PageHeader } from "../components/Layout";
import { HowButton } from "../components/LiveCalc";
import { Queue, QueueHead } from "../components/Queue";
import { ErrorNote, Skel } from "../components/States";
import { api, APPROVERS, type LedgerItem, type PolicyPreview, type Weights } from "../lib/api";
import { dateTime } from "../lib/format";
import { roleLabel, useToast, useUI } from "../lib/store";

type Tab = "weights" | "history" | "ledger";
const TABS: { id: Tab; label: string }[] = [
  { id: "weights", label: "Weights" }, { id: "history", label: "Version history" }, { id: "ledger", label: "Override ledger" },
];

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

const fmtW = (s: (typeof SLIDERS)[number], v: number) => (s.unit ? `${v.toFixed(0)} ${s.unit}` : v.toFixed(2));

export function PolicyPage() {
  const qc = useQueryClient();
  const role = useUI((s) => s.role);
  const policy = useQuery({ queryKey: ["policy"], queryFn: api.policy });
  const queue = useQuery({ queryKey: ["queue", 12], queryFn: () => api.queue(12) });
  const [fAsset, setFAsset] = useState("");
  const [fAppr, setFAppr] = useState("");
  const [params, setParams] = useSearchParams();
  const tab: Tab = (TABS.some((t) => t.id === params.get("tab")) ? params.get("tab") : "weights") as Tab;
  const setTab = (t: Tab) => setParams(t === "weights" ? {} : { tab: t }, { replace: true });
  const ledger = useQuery({ queryKey: ["overrides", fAsset, fAppr], queryFn: () => api.overrides({ asset: fAsset.trim(), approver: fAppr }),
                            placeholderData: (prev) => prev });
  const check = useQuery({ queryKey: ["overrides", "verify"], queryFn: api.verifyLedger });
  const [howLedger, setHowLedger] = useState(false);
  const ledgerCount = check.data?.checked;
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
    <div className="w-full max-w-7xl mx-auto px-8 py-8 flex flex-col gap-6">
      <PageHeader title="Policy and ledger"
        sub="Scoring weights are versioned, and every manual change to the ranking is recorded with its reason and approver" />
      <div role="tablist" aria-label="Policy and ledger" className="shrink-0 flex items-stretch gap-7 border-b border-rule h-11">
        {TABS.map((t) => (
          <button key={t.id} role="tab" id={`tab-${t.id}`} aria-selected={tab === t.id} aria-controls={`panel-${t.id}`}
            onClick={() => setTab(t.id)}
            className={`text-sm border-b-2 -mb-px transition-colors duration-100 ${tab === t.id ? "border-accent text-ink font-medium" : "border-transparent text-muted hover:text-ink"}`}>
            {t.label}
            {t.id === "ledger" && ledgerCount != null && <span className="num text-muted"> {ledgerCount}</span>}
          </button>
        ))}
        <span className="ml-auto self-center text-xs text-muted num">
          Policy v{policy.data?.version ?? "…"}
          {check.data && <> · {check.data.valid ? "ledger intact" : "ledger check failed"}</>}
        </span>
      </div>
      {tab === "weights" && (
    <div role="tabpanel" id="panel-weights" aria-labelledby="tab-weights" className="grid grid-cols-12 gap-6 items-start">
      <aside className="col-span-5 border border-rule rounded-md bg-card p-5">
        <h2 className="text-[15px] leading-[22px] font-medium">Policy weights</h2>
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
              <button disabled={!dirty || save.isPending} className="px-3 py-2 rounded-md bg-accent text-white hover:bg-accent-2 text-sm font-medium disabled:opacity-40">
                {save.isPending ? "Saving…" : `Save as v${(policy.data?.version ?? 0) + 1}`}
              </button>
              {dirty && <button type="button" onClick={() => setW(policy.data!.weights)} className="text-sm text-ink-2 underline underline-offset-2">Discard changes</button>}
            </div>
            <p className="text-xs text-muted">Saved as {roleLabel[role]}. Switch role in the header to save as someone else.</p>
          </form>
        )}
      </aside>

      <section className="col-span-7 sticky top-6 border border-rule rounded-md bg-card overflow-hidden" aria-labelledby="pq-h">
        <div className="px-4 py-3 border-b border-rule flex items-baseline justify-between">
          <h2 id="pq-h" className="text-[15px] leading-[22px] font-medium">Queue under v{policy.data?.version ?? "…"}</h2>
          <span className="text-[13px] text-muted">top {Math.min(4, queue.data?.items.length ?? 4)}; moves while you drag a weight</span>
        </div>
        <QueueHead />
        {queue.isError ? <div className="p-4"><ErrorNote error={queue.error} /></div> :
          <Queue items={queue.data?.items.slice(0, 4)} loading={queue.isLoading} selected={null} onOpen={() => {}} />}
      </section>
    </div>
      )}

      {tab === "history" && (
      <div role="tabpanel" id="panel-history" aria-labelledby="tab-history">
        <div className="border border-rule rounded-md bg-card px-5 py-4">
          <h2 className="text-[15px] leading-[22px] font-medium">Version history</h2>
          <table className="w-full text-sm mt-2">
            <thead><tr className="text-xs text-muted text-left border-b border-ink">
              <th className="font-medium py-1.5 w-12">Ver.</th><th className="font-medium py-1.5 w-32">When</th>
              <th className="font-medium py-1.5 w-28">By</th><th className="font-medium py-1.5">Change</th></tr></thead>
            <tbody>
              {policy.data?.versions.map((v) => (
                <tr key={v.version} className="border-b border-rule align-top">
                  <td className="py-2 num font-medium">{v.label}</td>
                  <td className="py-2 num text-ink-2">{dateTime(v.created_at)}</td>
                  <td className="py-2">{v.author}</td>
                  <td className="py-2">
                    {v.diff_text ? <span className="num">{v.diff_text}</span> : <span className="text-ink-2">{v.note || "Initial policy"}</span>}
                    {v.note && v.diff_text && <span className="block text-xs text-muted">{v.note}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-xs text-muted mt-3">Versions are never overwritten. Saving new weights on the Weights tab adds the next one.</p>
        </div>
      </div>
      )}

      {tab === "ledger" && (
      <div role="tabpanel" id="panel-ledger" aria-labelledby="tab-ledger">
        <div className="border border-rule rounded-md bg-card px-5 py-4">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-[15px] leading-[22px] font-medium">Override ledger</h2>
            <a href={`/api/overrides/export.csv?${new URLSearchParams(Object.entries({ asset: fAsset.trim(), approver: fAppr }).filter(([, v]) => v))}`}
              className="text-sm text-accent underline underline-offset-2" download>Export CSV</a>
          </div>
          <p className="text-xs mt-1 num" data-testid="ledger-check">
            {check.data ? (check.data.valid
              ? <span className="text-ink-2">Ledger intact · {check.data.checked} {check.data.checked === 1 ? "entry" : "entries"} verified</span>
              : <span className="text-warn font-medium">Ledger check failed at {check.data.first_bad} (entry {check.data.position} of {check.data.checked}). An entry was changed outside the application.</span>)
              : <span className="text-muted">Checking the ledger…</span>}
          </p>
          <p className="text-xs text-muted">Append-only. Each entry carries the SHA-256 hash of the one before; a reversal is a new entry.</p>
          <HowButton label="Check the chain live" className="mt-2" onClick={() => setHowLedger(true)} />
          <LedgerCalc open={howLedger} onClose={() => setHowLedger(false)} />
          <div className="flex gap-3 mt-3">
            <div className="flex-1">
              <label htmlFor="lf-asset" className="text-xs text-muted block mb-0.5">Asset</label>
              <input id="lf-asset" value={fAsset} onChange={(e) => setFAsset(e.target.value)} placeholder="ID or name"
                className="w-full px-2 py-1 border border-rule-2 rounded-sm bg-card text-sm" />
            </div>
            <div className="w-48">
              <label htmlFor="lf-appr" className="text-xs text-muted block mb-0.5">Approver</label>
              <select id="lf-appr" value={fAppr} onChange={(e) => setFAppr(e.target.value)}
                className="w-full px-2 py-1 border border-rule-2 rounded-sm bg-card text-sm">
                <option value="">All approvers</option>
                {APPROVERS.map((a) => <option key={a}>{a}</option>)}
              </select>
            </div>
          </div>
          {ledger.isLoading ? <Skel h={80} className="mt-3" /> : ledger.data?.items.length ? (
            <table className="w-full text-sm mt-3" aria-label="Override ledger, newest first">
              <thead><tr className="text-xs text-muted text-left border-b border-ink">
                <th className="font-medium py-1.5 pr-2 w-28">Entry</th>
                <th className="font-medium py-1.5 pr-2">Asset and reason</th>
                <th className="font-medium py-1.5 pr-3 w-20 text-right">Rank</th>
                <th className="font-medium py-1.5 w-36">Approver</th>
              </tr></thead>
              <tbody>
                {ledger.data.items.map((o) => <LedgerRow key={o.id} o={o} canRevert={role !== "citizen"} />)}
              </tbody>
            </table>
          ) : (
            <p className="text-sm text-ink-2 mt-3">
              {fAsset || fAppr ? "No entries match these filters." :
                "No overrides yet. To move a job, open it from the Briefing or the Work package and use “Override rank”. A reason and an approver are required."}
            </p>
          )}
        </div>
      </div>
      )}
    </div>
  );
}

function LedgerRow({ o, canRevert }: { o: LedgerItem; canRevert: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <tr className="border-b border-rule align-top" data-ledger={o.override_id}>
        <td className="py-2 pr-2">
          <div className="num font-medium">{o.override_id}</div>
          <div className="text-xs text-muted num">{dateTime(o.created_at)}</div>
          <div className="text-2xs text-muted num" title={`SHA-256 ${o.entry_hash}`}>#{o.hash_prefix}</div>
        </td>
        <td className="py-2 pr-2">
          <div className="font-medium">{o.asset_name.includes(o.asset_id) ? o.asset_name : `${o.asset_id} ${o.asset_name}`}</div>
          <div className="text-ink-2">“{o.reason}”</div>
          <div className="text-xs text-muted num">
            {o.kind === "revert" ? "Reversal" : `Index ${Math.round(o.original_index_100)} at the time`}, policy v{o.policy_version}
            {o.package_id && <>, package {o.package_id}</>}
          </div>
          {canRevert && o.kind === "override" && o.active && !open && (
            <button onClick={() => setOpen(true)} className="text-xs underline underline-offset-2 mt-1">Revert {o.override_id}</button>
          )}
        </td>
        <td className="py-2 pr-3 num text-right whitespace-nowrap">
          {o.kind === "revert" ? <span className="text-muted">—</span> : <>{o.original_rank} → {o.new_rank}</>}
        </td>
        <td className="py-2 text-ink-2">
          {o.approver}
          <div className="text-xs text-muted">by {o.actor_role.charAt(0).toUpperCase() + o.actor_role.slice(1)}</div>
        </td>
      </tr>
      {open && <tr className="border-b border-rule"><td colSpan={4} className="py-3"><RevertForm o={o} onClose={() => setOpen(false)} /></td></tr>}
    </>
  );
}

function RevertForm({ o, onClose }: { o: LedgerItem; onClose: () => void }) {
  const role = useUI((s) => s.role);
  const toast = useToast((s) => s.show);
  const qc = useQueryClient();
  const [reason, setReason] = useState("");
  const [approver, setApprover] = useState("");
  const m = useMutation({
    mutationFn: () => api.revertOverride(o.override_id, { reason: reason.trim(), approver, actor_role: role }),
    onSuccess: (r) => { toast(r.message); qc.invalidateQueries(); onClose(); },
  });
  const valid = reason.trim().length >= 15 && !!approver;
  return (
    <form className="flex flex-col gap-2 bg-card border border-rule rounded-sm p-3"
      onSubmit={(e) => { e.preventDefault(); if (valid) m.mutate(); }} aria-label={`Revert ${o.override_id}`}>
      <p className="text-sm">Reverting adds a new entry, “Reverted {o.override_id}”. The original entry stays in the ledger.</p>
      <label htmlFor={`rv-${o.id}`} className="text-xs text-muted">Reason</label>
      <input id={`rv-${o.id}`} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500}
        className="px-2 py-1 border border-rule-2 rounded-sm bg-paper text-sm" placeholder="At least 15 characters" />
      <label htmlFor={`ra-${o.id}`} className="text-xs text-muted">Approver</label>
      <select id={`ra-${o.id}`} value={approver} onChange={(e) => setApprover(e.target.value)}
        className="px-2 py-1 border border-rule-2 rounded-sm bg-paper text-sm">
        <option value="">Choose who approves this change</option>
        {APPROVERS.map((a) => <option key={a}>{a}</option>)}
      </select>
      {m.isError && <p role="alert" className="text-sm text-warn">{(m.error as Error).message}</p>}
      <div className="flex gap-3 items-center">
        <button disabled={!valid || m.isPending} className="px-3 py-1.5 rounded-md bg-accent text-white hover:bg-accent-2 text-sm font-medium disabled:opacity-40">
          {m.isPending ? "Recording…" : `Revert ${o.override_id}`}
        </button>
        <button type="button" onClick={onClose} className="text-sm text-ink-2 underline underline-offset-2">Cancel</button>
      </div>
    </form>
  );
}
