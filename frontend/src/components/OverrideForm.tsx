import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api, APPROVERS } from "../lib/api";
import { roleLabel, useToast, useUI } from "../lib/store";
import { RiskBadge } from "./RiskBadge";

const REASON_MIN = 15;

export interface OverrideTarget {
  assetId: string;
  name: string;
  rank: number;
  queueSize: number;
  index: number;
  riskClass: number;
}

/**
 * Manual override of one job's final rank. The computed score is never changed: the server writes a new
 * entry to the append-only ledger and re-orders the queue. Only engineers and the commissioner see this.
 */
export function OverrideForm({ t, packageId, onDone, idPrefix = "ov" }:
  { t: OverrideTarget; packageId?: string | null; onDone?: (overrideId: string) => void; idPrefix?: string }) {
  const role = useUI((s) => s.role);
  const toast = useToast((s) => s.show);
  const qc = useQueryClient();
  const packages = useQuery({ queryKey: ["packages"], queryFn: api.packages, staleTime: 30_000 });
  const [to, setTo] = useState(t.rank === 1 ? 2 : Math.max(1, t.rank - 5));
  const [reason, setReason] = useState("");
  const [approver, setApprover] = useState("");
  const [pkg, setPkg] = useState(packageId ?? "");
  const [touched, setTouched] = useState(false);

  const m = useMutation({
    mutationFn: () => api.addOverride({ asset_id: t.assetId, to_rank: to, reason: reason.trim(), approver,
                                        actor_role: role, package_id: pkg || null }),
    onSuccess: (r) => {
      setReason(""); setTouched(false);
      toast(r.message);
      qc.invalidateQueries();
      onDone?.(r.override.override_id);
    },
  });

  const len = reason.trim().length;
  const rankOk = Number.isInteger(to) && to >= 1 && to <= t.queueSize && to !== t.rank;
  const errors = {
    rank: !rankOk ? (to === t.rank ? "Choose a rank different from the current one." : `Enter a rank from 1 to ${t.queueSize}.`) : null,
    reason: len < REASON_MIN ? `${REASON_MIN - len} more character${REASON_MIN - len === 1 ? "" : "s"} needed` : null,
    approver: !approver ? "Choose who approves this change." : null,
  };
  const valid = !errors.rank && !errors.reason && !errors.approver;
  const id = (s: string) => `${idPrefix}-${s}`;
  if (role === "citizen") return null;

  return (
    <form noValidate className="flex flex-col gap-3" aria-label={`Override rank of ${t.assetId}`}
      onSubmit={(e) => { e.preventDefault(); setTouched(true); if (valid) m.mutate(); }}>
      <div className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm border border-rule rounded-sm bg-card px-3 py-2">
        <span className="text-muted">Asset</span>
        <span>{t.name.includes(t.assetId) ? t.name : <><span className="num font-medium">{t.assetId}</span> {t.name}</>}</span>
        <span className="text-muted">Current rank</span>
        <span className="num">{t.rank} of {t.queueSize}</span>
        <span className="text-muted">Priority index</span>
        <RiskBadge index={t.index} rc={t.riskClass} />
      </div>
      <div>
        <label htmlFor={id("rank")} className="text-sm block mb-1">New rank</label>
        <input id={id("rank")} type="number" min={1} max={t.queueSize} step={1} value={Number.isNaN(to) ? "" : to}
          onChange={(e) => setTo(e.target.valueAsNumber)} aria-invalid={touched && !!errors.rank}
          aria-describedby={id("rank-err")} className="num w-24 px-2 py-1 border border-rule-2 rounded-sm bg-card" />
        {touched && errors.rank && <span id={id("rank-err")} className="block text-xs text-warn mt-0.5">{errors.rank}</span>}
      </div>
      <div>
        <label htmlFor={id("reason")} className="text-sm block mb-1">Reason, recorded in the ledger</label>
        <textarea id={id("reason")} rows={2} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500}
          placeholder="For example: on the Dasara procession route on Saturday" aria-invalid={touched && !!errors.reason}
          className="w-full px-2 py-1.5 border border-rule-2 rounded-sm bg-card text-sm" aria-describedby={id("count")} />
        <span id={id("count")} className={`text-xs num ${errors.reason && touched ? "text-warn" : "text-muted"}`}>
          {errors.reason ?? `${len} characters`}
        </span>
      </div>
      <div>
        <label htmlFor={id("appr")} className="text-sm block mb-1">Approver</label>
        <select id={id("appr")} value={approver} onChange={(e) => setApprover(e.target.value)} aria-invalid={touched && !!errors.approver}
          className="w-full px-2 py-1.5 border border-rule-2 rounded-sm bg-card text-sm">
          <option value="">Choose who approves this change</option>
          {APPROVERS.map((a) => <option key={a}>{a}</option>)}
        </select>
        {touched && errors.approver && <span className="block text-xs text-warn mt-0.5">{errors.approver}</span>}
      </div>
      <div>
        <label htmlFor={id("pkg")} className="text-sm block mb-1">Affected work package <span className="text-muted">(optional)</span></label>
        <select id={id("pkg")} value={pkg} onChange={(e) => setPkg(e.target.value)}
          className="w-full px-2 py-1.5 border border-rule-2 rounded-sm bg-card text-sm">
          <option value="">None</option>
          {packageId && !packages.data?.items.some((p) => p.id === packageId) && <option value={packageId}>{packageId}</option>}
          {packages.data?.items.map((p) => (
            <option key={p.id} value={p.id}>{p.id}, ₹{p.params.budget_lakh} lakh, {p.params.crews} crews, {p.params.days} days</option>
          ))}
        </select>
      </div>
      {m.isError && <p role="alert" className="text-sm text-warn">{(m.error as Error).message}</p>}
      <div className="flex items-center gap-3">
        <button disabled={m.isPending}
          className="px-3 py-1.5 rounded-md bg-accent text-white hover:bg-accent-2 text-sm font-medium disabled:opacity-40">
          {m.isPending ? "Recording…" : "Record override"}
        </button>
        <span className="text-xs text-muted">Recorded as {roleLabel[role]}. The score is not changed.</span>
      </div>
    </form>
  );
}
