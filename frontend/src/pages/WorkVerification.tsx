/**
 * Work verification: proof that a job is done, waiting for someone other than the officer who sent it.
 * The reviewer sees the complaint photo against the proof, the server's checks on every photo, and what the
 * officer says was done, then approves (the grievance closes) or sends it back with a reason.
 */
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from "framer-motion";
import { ArrowLeftRight, Check, FileText, Undo2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Card, PageHeader } from "../components/Layout";
import { ActError, AREA, Btn, Pill, useAct, useCanAct } from "../components/Ops";
import { Checks, FileThumb, PROOF_LABEL, PROOF_TONE, ProofCard, Summary } from "../components/proof/ProofParts";
import { ErrorNote, Skel } from "../components/States";
import { ops, type ProofDetail, type ProofFile, type ProofState } from "../lib/api";
import { useAuthStore } from "../lib/authStore";
import { ago, dateTime } from "../lib/format";

const TABS: { id: ProofState; label: string }[] = [
  { id: "pending", label: "Waiting" }, { id: "verified", label: "Verified" }, { id: "returned", label: "Sent back" },
];
const REFRESH = [["ops-proofs"], ["ops-proof"], ["ops-grievance"], ["ops-grievances"], ["ops-analytics"]];

export function WorkVerificationPage() {
  const reduce = useReducedMotion();
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState<ProofState>("pending");
  const list = useQuery({ queryKey: ["ops-proofs", tab], queryFn: () => ops.proofs(tab), refetchInterval: 30_000 });
  const items = list.data?.items ?? [];
  const sel = params.get("proof") ?? items[0]?.id ?? null;
  const pick = (id: string | null) => setParams(id ? { proof: id } : {}, { replace: true });

  return (
    <div className="max-w-7xl mx-auto px-8 py-7 flex flex-col gap-6">
      <PageHeader title="Work verification" sub="Proof that a job is done, checked by someone other than the officer who sent it. Approving closes the grievance; the residents who reported it see the photos." />
      <LayoutGroup id="wv-tabs">
        <div role="tablist" aria-label="Proof" className="flex gap-1 p-1 rounded-lg bg-paper-2 w-fit">
          {TABS.map((t) => (
            <button key={t.id} role="tab" type="button" aria-selected={tab === t.id} onClick={() => { setTab(t.id); pick(null); }}
              className={`relative h-8 px-3 rounded-md text-[13px] font-medium inline-flex items-center gap-2 ${tab === t.id ? "text-ink" : "text-muted hover:text-ink"}`}>
              {tab === t.id && <motion.span layoutId="wv-plate" className="absolute inset-0 rounded-md bg-card shadow-[var(--shadow-raise)]" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
              <span className="relative">{t.label}</span>
              {list.data && <span className="relative num text-2xs text-muted">{list.data.counts[t.id]}</span>}
            </button>
          ))}
        </div>
      </LayoutGroup>

      {list.error ? <ErrorNote error={list.error} onRetry={() => list.refetch()} /> : list.isLoading ? <Skel h={240} /> : !items.length ? (
        <p className="border border-dashed border-rule-2 rounded-lg p-8 text-sm text-muted">
          {tab === "pending" ? "Nothing is waiting to be verified. Officers send proof from a grievance once the work is in progress." : `No proof has been ${tab === "verified" ? "verified" : "sent back"} yet.`}
        </p>
      ) : (
        <div className="grid grid-cols-12 gap-5 items-start">
          <ul aria-label="Proofs" className="col-span-12 lg:col-span-4 flex flex-col gap-2">
            {items.map((p, i) => {
              const on = p.id === sel;
              const photo = p.files.find((f) => f.kind === "photo");
              return (
                <motion.li key={p.id} initial={reduce ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: reduce ? 0 : Math.min(i, 8) * 0.03 }}>
                  <button type="button" onClick={() => pick(p.id)} aria-current={on || undefined}
                    className={`w-full text-left flex gap-3 p-3 rounded-lg border transition-colors ${on ? "border-accent bg-accent-soft" : "border-rule bg-card hover:bg-paper"}`}>
                    {photo ? <img src={photo.url} alt="" className="w-16 h-14 object-cover rounded-md border border-rule shrink-0" />
                      : <span className="w-16 h-14 rounded-md bg-paper-2 shrink-0" />}
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2 text-xs text-muted num">{p.case_id}<span className="ml-auto"><Summary s={p.summary} /></span></span>
                      <span className="block text-sm font-semibold leading-snug truncate mt-0.5">{p.title}</span>
                      <span className="block text-xs text-muted mt-0.5">{p.submitted_by.split(" (")[0]}, {ago(p.submitted_at)}</span>
                    </span>
                  </button>
                </motion.li>
              );
            })}
          </ul>
          <div className="col-span-12 lg:col-span-8">
            <AnimatePresence mode="wait" initial={false}>
              {sel && <motion.div key={sel} initial={reduce ? { opacity: 0 } : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}><Review id={sel} onDone={() => pick(null)} /></motion.div>}
            </AnimatePresence>
          </div>
        </div>
      )}
    </div>
  );
}

function Review({ id, onDone }: { id: string; onDone: () => void }) {
  const q = useQuery({ queryKey: ["ops-proof", id], queryFn: () => ops.proof(id) });
  const p = q.data;
  const [fi, setFi] = useState(0);
  useEffect(() => setFi(0), [id]);
  if (q.error) return <ErrorNote error={q.error} />;
  if (!p) return <Skel h={420} />;
  const file = p.files[fi] ?? p.files[0];
  const photo = file.kind === "photo" ? file : p.files.find((f) => f.kind === "photo")!;

  return (
    <section aria-label={`Review ${p.id}`} className="flex flex-col gap-5">
      <Card title={p.title!} aside={<Pill tone={PROOF_TONE[p.state]}>{PROOF_LABEL[p.state]}</Pill>}>
        <div className="p-4 flex flex-col gap-4">
          <p className="text-sm text-ink-2">
            <Link to={`/grievances/${p.case_id}`} className="font-semibold text-accent hover:underline num">{p.case_id}</Link>, {p.department}.
            {" "}Officer {p.officer ?? "not named"}. Proof <span className="num">{p.id}</span> sent by {p.submitted_by}, {dateTime(p.submitted_at)}.
          </p>
          <Compare before={p.before[0]} after={photo} />
          <div className="rounded-md bg-paper px-3.5 py-3">
            <p className="text-xs text-muted">What the officer says was done</p>
            <p className="text-sm mt-0.5">{p.note}</p>
          </div>
        </div>
      </Card>

      <Card title="Files and checks" aside={<Summary s={p.summary} />}>
        <div className="p-4 grid grid-cols-1 md:grid-cols-[auto_minmax(0,1fr)] gap-5">
          <div role="tablist" aria-label="Files" className="flex md:flex-col gap-2">
            {p.files.map((f, i) => (
              <button key={f.url} role="tab" type="button" aria-selected={i === fi} onClick={() => setFi(i)}
                className={`rounded-md p-0.5 ring-2 transition-shadow ${i === fi ? "ring-accent" : "ring-transparent hover:ring-rule-2"}`}>
                <FileThumb f={f} className="w-20 h-16" />
              </button>
            ))}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold truncate">{file.name}</p>
            {file.kind === "photo" ? (
              <>
                <img src={file.url} alt={file.name} className="mt-2 w-full max-h-72 object-contain rounded-md bg-paper-2 border border-rule" />
                <div className="mt-3"><Checks checks={file.checks ?? []} /></div>
              </>
            ) : (
              <a href={file.url} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-2 h-10 px-4 rounded-md border border-rule-2 bg-card hover:bg-paper text-sm font-semibold">
                <FileText size={16} aria-hidden />Open the document ({Math.max(1, Math.round(file.size / 1024))} KB)
              </a>
            )}
          </div>
        </div>
      </Card>

      {p.state === "pending" ? <div data-tour="decide"><Decide p={p} onDone={onDone} /></div> : (
        <Card title="Decision"><div className="p-4"><ProofCard p={p} link={false} /></div></Card>
      )}
      {p.history.length > 0 && (
        <Card title="Earlier proof for this grievance">
          <div className="p-4 flex flex-col gap-5">{p.history.map((h) => <ProofCard key={h.id} p={h} link={false} />)}</div>
        </Card>
      )}
    </section>
  );
}

/** Drag across to compare the complaint photo with the proof photo. */
function Compare({ before, after }: { before?: { id: string; url: string }; after: ProofFile }) {
  const [x, setX] = useState(50);
  if (!before) {
    return (
      <div>
        <img src={after.url} alt={`Proof photo ${after.name}`} className="w-full h-72 object-cover rounded-md border border-rule" />
        <p className="text-xs text-muted mt-1.5">No photo came with the complaint, so there is nothing to compare against.</p>
      </div>
    );
  }
  return (
    <div>
      <div className="relative h-72 rounded-md overflow-hidden border border-rule select-none">
        <img src={after.url} alt={`After: ${after.name}`} className="absolute inset-0 w-full h-full object-cover" />
        <img src={before.url} alt={`Before: complaint photo with ${before.id}`} className="absolute inset-0 w-full h-full object-cover"
          style={{ clipPath: `inset(0 ${100 - x}% 0 0)` }} />
        <span aria-hidden className="absolute top-0 bottom-0 w-0.5 bg-white shadow" style={{ left: `${x}%` }}>
          <span className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-8 h-8 rounded-full bg-white shadow grid place-items-center text-ink"><ArrowLeftRight size={15} /></span>
        </span>
        <span className="absolute left-2 top-2 text-2xs font-semibold px-2 py-0.5 rounded bg-black/60 text-white">Before, {before.id}</span>
        <span className="absolute right-2 top-2 text-2xs font-semibold px-2 py-0.5 rounded bg-black/60 text-white">After</span>
        <input type="range" min={0} max={100} value={x} onChange={(e) => setX(Number(e.target.value))} aria-label="Compare before and after"
          className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize" />
      </div>
    </div>
  );
}

function Decide({ p, onDone }: { p: ProofDetail; onDone: () => void }) {
  const can = useCanAct();
  const me = useAuthStore((s) => s.user?.id);
  const [note, setNote] = useState("");
  const act = useAct((d: "approve" | "reject") => ops.decideProof(p.id, d, note), REFRESH, () => { setNote(""); onDone(); });
  if (!can) return null;
  const own = p.submitted_by_id === me;
  return (
    <Card title="Decision">
      <div className="p-4 flex flex-col gap-3">
        {own ? <p className="text-sm text-ink-2">You sent this proof, so someone else must verify it.</p> : (
          <>
            <div>
              <label htmlFor="wv-note" className="block text-[13px] font-medium text-ink-2 mb-1.5">Note <span className="text-muted font-normal">(needed to send it back)</span></label>
              <textarea id="wv-note" rows={2} className={AREA} value={note} onChange={(e) => setNote(e.target.value)}
                placeholder="For example: the far photo is not this road; send one showing the junction" />
            </div>
            <div className="flex flex-wrap gap-2">
              <Btn busy={act.isPending && act.variables === "approve"} onClick={() => act.mutate("approve")}><Check size={15} aria-hidden /> Approve and close grievance</Btn>
              <Btn kind="line" busy={act.isPending && act.variables === "reject"} disabled={note.trim().length < 5} onClick={() => act.mutate("reject")}>
                <Undo2 size={15} aria-hidden /> Send back
              </Btn>
            </div>
            {(p.summary?.fail ?? 0) > 0 && <p className="text-[13px] text-warn">{p.summary!.fail} check{p.summary!.fail === 1 ? "" : "s"} failed. Look at them before approving.</p>}
          </>
        )}
        <ActError text={act.errorText} />
      </div>
    </Card>
  );
}
