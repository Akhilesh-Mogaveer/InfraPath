/**
 * Inspection lab: a field photo goes to the server, which checks whether it is good enough to judge
 * (sharpness, exposure, size) and runs the same severity model that scores citizen reports.
 * Each inspection is stored, and one linked to a grievance appears in that grievance's history.
 */
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Check, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Card, PageHeader, SummaryStrip } from "../components/Layout";
import { ActError, Btn, Field, INPUT, PhotoInput, Pill, TD, TH, useAct, useCanAct } from "../components/Ops";
import { ErrorNote, Skel } from "../components/States";
import { ops, type Inspection } from "../lib/api";
import { CATEGORY_LABEL, ago, int } from "../lib/format";

const STEPS = ["Upload the photo", "Check sharpness and exposure", "Run the severity model", "Save the inspection"];

export function InspectionLabPage() {
  const [params] = useSearchParams();
  const can = useCanAct();
  const list = useQuery({ queryKey: ["ops-inspections"], queryFn: ops.inspections });
  const [file, setFile] = useState<File | null>(null);
  const [category, setCategory] = useState("pothole");
  const [caseId, setCaseId] = useState(params.get("case") ?? "");
  const [assetId, setAssetId] = useState(params.get("asset") ?? "");
  const [result, setResult] = useState<Inspection | null>(null);
  const run = useAct((fd: FormData) => ops.inspect(fd), [["ops-inspections"], ["ops-grievance"]], (r) => setResult(r));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return;
    setResult(null);
    const fd = new FormData();
    fd.append("photo", file);
    fd.append("category", category);
    if (caseId.trim()) fd.append("case_id", caseId.trim().toUpperCase());
    if (assetId.trim()) fd.append("asset_id", assetId.trim().toUpperCase());
    run.mutate(fd);
  };

  const items = list.data?.items ?? [];
  const usable = items.filter((i) => i.quality.usable).length;
  const avg = items.length ? items.reduce((s, i) => s + i.severity, 0) / items.length : 0;

  return (
    <div className="max-w-7xl mx-auto px-8 py-7 flex flex-col gap-6">
      <PageHeader title="Inspection lab"
        sub="Check a field photo before it counts: the server tests whether it can be judged, then grades the damage with the severity model used for citizen reports." />

      <SummaryStrip label="Inspections so far" items={[
        { label: "Inspections", value: list.data ? int(list.data.total) : "…" },
        { label: "Usable photos", value: list.data ? int(usable) : "…", note: items.length ? `${Math.round((usable / items.length) * 100)}% of uploads` : undefined },
        { label: "Average severity", value: items.length ? `${avg.toFixed(1)} of 5` : "None yet" },
        { label: "Linked to grievances", value: list.data ? int(items.filter((i) => i.case_id).length) : "…" },
      ]} />

      <div className="grid grid-cols-12 gap-5 items-start">
        <Card className="col-span-12 lg:col-span-5" title="New inspection">
          {can ? (
            <form onSubmit={submit} className="p-4 flex flex-col gap-4">
              <Field label="Photo"><PhotoInput id="ins-photo" file={file} onFile={setFile} /></Field>
              <Field label="What is in the photo" htmlFor="ins-cat">
                <select id="ins-cat" className={INPUT} value={category} onChange={(e) => setCategory(e.target.value)}>
                  {Object.entries(CATEGORY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Grievance (optional)" htmlFor="ins-case" hint="For example C-0305">
                  <input id="ins-case" className={INPUT} value={caseId} onChange={(e) => setCaseId(e.target.value)} />
                </Field>
                <Field label="Asset (optional)" htmlFor="ins-asset" hint="For example R-1890">
                  <input id="ins-asset" className={INPUT} value={assetId} onChange={(e) => setAssetId(e.target.value)} />
                </Field>
              </div>
              <div><Btn type="submit" busy={run.isPending} disabled={!file}>Inspect photo</Btn></div>
              <ActError text={run.errorText} />
            </form>
          ) : <p className="p-4 text-sm text-muted">Sign in as an engineer or the commissioner to run inspections.</p>}
        </Card>

        <div className="col-span-12 lg:col-span-7">
          <AnimatePresence mode="wait">
            {run.isPending ? <Running key="run" /> : result ? <Result key={result.id} r={result} /> : (
              <motion.div key="empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="border border-dashed border-rule-2 rounded-lg p-8 text-sm text-muted">
                Choose a photo and select Inspect photo. The checks run on the server and the result appears here.
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      <Card title="Recent inspections" aside={list.data ? `${int(list.data.total)} stored` : undefined}>
        {list.error ? <div className="p-4"><ErrorNote error={list.error} compact /></div> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr>
                <th className={TH}>Inspection</th><th className={TH}>Photo</th><th className={TH}>Severity</th>
                <th className={TH}>Quality</th><th className={TH}>Linked to</th><th className={TH}>By</th>
              </tr></thead>
              <tbody>
                {list.isLoading && <tr><td className={TD} colSpan={6}><Skel h={14} /></td></tr>}
                {!list.isLoading && !items.length && <tr><td className={`${TD} text-muted`} colSpan={6}>No inspections yet. The first one you run appears here.</td></tr>}
                {items.map((i) => (
                  <tr key={i.id} className="border-b border-rule last:border-0">
                    <td className={`${TD} font-medium num`}>{i.id}<span className="block text-xs text-muted font-normal">{ago(i.created_at)}</span></td>
                    <td className={TD}>{i.photo_url && <img src={i.photo_url} alt={`Photo for ${i.id}`} className="w-12 h-9 object-cover rounded border border-rule" />}</td>
                    <td className={`${TD} num`}>{i.severity.toFixed(1)} of 5 <span className="text-xs text-muted">({Math.round(i.confidence * 100)}% sure)</span></td>
                    <td className={TD}>{i.quality.usable ? <Pill tone="ok">Usable</Pill> : <Pill tone="bad">{i.quality.issues.join(", ")}</Pill>}</td>
                    <td className={TD}>
                      {i.case_id ? <Link className="text-accent font-medium hover:underline" to={`/grievances/${i.case_id}`}>{i.case_id}</Link> : i.asset_id ?? <span className="text-muted">Nothing</span>}
                    </td>
                    <td className={`${TD} text-ink-2`}>{i.actor}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

/** While the server works: the real steps, ticking over. They are honest about order, not about timing. */
function Running() {
  const reduce = useReducedMotion();
  const [n, setN] = useState(0);
  useEffect(() => {
    if (reduce) return;
    const t = setInterval(() => setN((k) => Math.min(STEPS.length - 1, k + 1)), 380);
    return () => clearInterval(t);
  }, [reduce]);
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} role="status" aria-live="polite"
      className="border border-rule rounded-lg bg-card p-5">
      <p className="text-sm font-semibold">Inspecting<span className="calc-dots" /></p>
      <ol className="mt-3 flex flex-col gap-2">
        {STEPS.map((s, i) => (
          <li key={s} className={`flex items-center gap-2.5 text-sm ${i > n ? "opacity-40" : ""}`}>
            <span aria-hidden className={`w-4 h-4 rounded-full grid place-items-center ${i < n ? "bg-accent text-white" : "border-2 border-accent"}`}>
              {i < n ? <Check size={10} strokeWidth={3} /> : i === n ? <span className="calc-spin w-1.5 h-1.5 rounded-full border-2 border-accent border-t-transparent" /> : null}
            </span>
            {s}
          </li>
        ))}
      </ol>
    </motion.div>
  );
}

function Result({ r }: { r: Inspection }) {
  const reduce = useReducedMotion();
  const q = r.quality;
  const checks = [
    { label: "Sharp enough to judge", ok: !q.issues.includes("blurred"), value: `edge variance ${int(q.sharpness)}, needs 120` },
    { label: "Exposure", ok: !q.issues.includes("too dark") && !q.issues.includes("overexposed"), value: `mean brightness ${int(q.brightness)} of 255, needs 45 to 225` },
    { label: "Resolution", ok: !q.issues.includes("low resolution"), value: `${int(q.width)} × ${int(q.height)}, needs 320 on the short side` },
  ];
  return (
    <motion.div initial={reduce ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
      role="region" aria-label="Inspection result" className="border border-rule rounded-lg bg-card overflow-hidden">
      <div className="grid grid-cols-5">
        {r.photo_url && <img src={r.photo_url} alt="Inspected photo" className="col-span-2 h-full w-full object-cover min-h-[220px]" />}
        <div className="col-span-3 p-5 flex flex-col gap-4">
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-sm font-semibold">{r.id}: {CATEGORY_LABEL[q.category] ?? q.category}</p>
            {q.usable ? <Pill tone="ok">Usable</Pill> : <Pill tone="bad">Retake the photo</Pill>}
          </div>
          <div>
            <p className="text-xs text-muted">Severity</p>
            <p className="text-[34px] leading-10 font-bold tracking-[-0.02em] num">{r.severity.toFixed(1)}<span className="text-base text-muted font-semibold"> of 5</span></p>
            <div className="mt-1 h-1.5 rounded-full bg-paper-2 overflow-hidden">
              <motion.div className="h-full bg-accent" initial={{ width: 0 }} animate={{ width: `${(r.severity / 5) * 100}%` }} transition={{ duration: reduce ? 0 : 0.6, ease: [0.25, 1, 0.5, 1] }} />
            </div>
            <p className="text-xs text-muted mt-1.5">{r.model}, {Math.round(r.confidence * 100)}% confident</p>
          </div>
          <ul className="flex flex-col gap-2">
            {checks.map((c) => (
              <li key={c.label} className="flex items-start gap-2 text-sm">
                <span aria-hidden className={`mt-0.5 w-4 h-4 rounded-full grid place-items-center text-white ${c.ok ? "bg-ok" : "bg-warn"}`}>
                  {c.ok ? <Check size={10} strokeWidth={3} /> : <X size={10} strokeWidth={3} />}
                </span>
                <span><span className="font-medium">{c.label}</span><span className="block text-xs text-muted num">{c.value}</span></span>
              </li>
            ))}
          </ul>
          {r.case_id && <Link to={`/grievances/${r.case_id}`} className="text-sm font-semibold text-accent hover:underline">Added to grievance {r.case_id}</Link>}
        </div>
      </div>
    </motion.div>
  );
}
