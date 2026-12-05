/**
 * Proof of work, the staff side: the officer's uploader, the server's checks on each photo, and a compact card
 * for a proof and what was decided about it.
 */
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { CircleAlert, CircleCheck, CircleX, FileText, ImagePlus, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ops, type Proof, type ProofCheck, type ProofFile } from "../../lib/api";
import { dateTime } from "../../lib/format";
import { ActError, AREA, Btn, Pill, useAct } from "../Ops";

export const PROOF_LABEL = { pending: "Waiting to be verified", verified: "Verified", returned: "Sent back" } as const;
export const PROOF_TONE = { pending: "wait", verified: "ok", returned: "bad" } as const;
const CHECK_NAME: Record<ProofCheck["id"], string> = { quality: "Clear enough", fresh: "New picture", time: "When taken", place: "Where taken" };
const MAX = 6;

export function CheckIcon({ r, size = 15 }: { r: ProofCheck["result"]; size?: number }) {
  if (r === "pass") return <CircleCheck size={size} className="text-ok shrink-0" aria-label="Passed" />;
  if (r === "fail") return <CircleX size={size} className="text-warn shrink-0" aria-label="Failed" />;
  return <CircleAlert size={size} className="text-[#8A6414] shrink-0" aria-label="Not known" />;
}

export function Checks({ checks }: { checks: ProofCheck[] }) {
  return (
    <ul className="flex flex-col gap-2">
      {checks.map((c) => (
        <li key={c.id} className="flex items-start gap-2 text-sm">
          <CheckIcon r={c.result} />
          <span><span className="font-medium">{CHECK_NAME[c.id]}.</span> <span className="text-ink-2">{c.text}</span></span>
        </li>
      ))}
    </ul>
  );
}

export function Summary({ s }: { s?: { pass: number; warn: number; fail: number } }) {
  if (!s) return null;
  return (
    <span className="inline-flex items-center gap-2.5 text-xs num">
      <span className="inline-flex items-center gap-1"><CheckIcon r="pass" size={13} />{s.pass}</span>
      <span className="inline-flex items-center gap-1"><CheckIcon r="warn" size={13} />{s.warn}</span>
      <span className="inline-flex items-center gap-1"><CheckIcon r="fail" size={13} />{s.fail}</span>
    </span>
  );
}

export function FileThumb({ f, className = "w-20 h-16" }: { f: ProofFile; className?: string }) {
  return f.kind === "photo"
    ? <img src={f.url} alt={f.name} className={`${className} object-cover rounded-md border border-rule`} />
    : <span className={`${className} rounded-md border border-rule bg-paper-2 grid place-items-center text-ink-2`} title={f.name}><FileText size={20} aria-label={`Document ${f.name}`} /></span>;
}

/** A proof as a card: who sent it, the files, the checks in short, and the decision if there is one. */
export function ProofCard({ p, link = true }: { p: Proof; link?: boolean }) {
  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <Pill tone={PROOF_TONE[p.state]}>{PROOF_LABEL[p.state]}</Pill>
        <span className="text-xs text-muted num">{p.id}</span>
        <span className="ml-auto"><Summary s={p.summary} /></span>
      </div>
      <p className="text-sm">{p.note}</p>
      <div className="flex flex-wrap gap-2">{p.files.map((f) => <a key={f.url} href={f.url} target="_blank" rel="noreferrer"><FileThumb f={f} className="w-16 h-12" /></a>)}</div>
      <p className="text-xs text-muted">Sent by {p.submitted_by}, {dateTime(p.submitted_at)}</p>
      {p.decided_by && (
        <p className={`text-[13px] rounded-md px-3 py-2 ${p.state === "verified" ? "bg-[#E6F2EC] text-ok" : "bg-[#F7E4E1] text-warn"}`}>
          {p.state === "verified" ? "Verified" : "Sent back"} by {p.decided_by}, {dateTime(p.decided_at!)}{p.decision_note ? `: “${p.decision_note}”` : "."}
        </p>
      )}
      {link && p.state === "pending" && <Link to={`/verification?proof=${p.id}`} className="text-sm font-semibold text-accent hover:underline w-fit">Open in work verification</Link>}
    </div>
  );
}

/** The officer's form: photos of the finished work, any documents, and what was done. */
export function ProofUploader({ caseId, refresh, returned }: { caseId: string; refresh: (string[])[]; returned?: Proof }) {
  const reduce = useReducedMotion();
  const [files, setFiles] = useState<File[]>([]);
  const [note, setNote] = useState("");
  const [over, setOver] = useState(false);
  const urls = useMemo(() => files.map((f) => (f.type.startsWith("image/") ? URL.createObjectURL(f) : null)), [files]);
  useEffect(() => () => urls.forEach((u) => u && URL.revokeObjectURL(u)), [urls]);
  const send = useAct((fd: FormData) => ops.submitProof(caseId, fd), refresh, () => { setFiles([]); setNote(""); });
  const add = (list: FileList | null) => list && setFiles((cur) => [...cur, ...Array.from(list)].slice(0, MAX));
  const photos = files.filter((f) => f.type.startsWith("image/")).length;
  const ready = photos > 0 && note.trim().length >= 10;

  return (
    <div className="flex flex-col gap-3">
      {returned && (
        <p className="text-[13px] rounded-md px-3 py-2 bg-[#F7E4E1] text-warn">
          {returned.decided_by} sent the last proof back: “{returned.decision_note}”. Attach new proof that answers it.
        </p>
      )}
      <label htmlFor="proof-files"
        onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); add(e.dataTransfer.files); }}
        className={`cursor-pointer rounded-lg border-2 border-dashed px-4 py-5 text-center transition-colors ${over ? "border-accent bg-accent-soft" : "border-rule-2 bg-card hover:border-accent"}`}>
        <ImagePlus size={20} className="mx-auto text-ink-2" aria-hidden />
        <span className="block text-sm font-semibold mt-1.5">Add photos of the finished work</span>
        <span className="block text-xs text-muted mt-0.5">Drop files here or choose them. Up to {MAX}: photos (JPEG, PNG, WebP) and PDF documents such as a measurement sheet.</span>
        <input id="proof-files" type="file" multiple accept="image/jpeg,image/png,image/webp,application/pdf" className="sr-only"
          onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
      </label>
      {files.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label="Files to send">
          <AnimatePresence initial={false}>
            {files.map((f, i) => (
              <motion.li key={`${f.name}-${i}`} layout={!reduce} initial={reduce ? false : { opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9 }} className="relative">
                {urls[i] ? <img src={urls[i]!} alt={f.name} className="w-20 h-16 object-cover rounded-md border border-rule" />
                  : <span className="w-20 h-16 rounded-md border border-rule bg-paper-2 grid place-items-center text-ink-2" title={f.name}><FileText size={20} aria-label={f.name} /></span>}
                <button type="button" onClick={() => setFiles((cur) => cur.filter((_, j) => j !== i))} aria-label={`Remove ${f.name}`}
                  className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-ink text-white grid place-items-center"><X size={12} /></button>
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}
      <div>
        <label htmlFor="proof-note" className="block text-[13px] font-medium text-ink-2 mb-1.5">What was done</label>
        <textarea id="proof-note" rows={2} className={AREA} value={note} onChange={(e) => setNote(e.target.value)}
          placeholder="For example: filled and compacted 3 potholes, relaid 12 m of edge" />
      </div>
      <div className="flex items-center gap-3">
        <Btn busy={send.isPending} disabled={!ready} onClick={() => {
          const fd = new FormData();
          files.forEach((f) => fd.append("files", f));
          fd.append("note", note);
          send.mutate(fd);
        }}>Send proof for verification</Btn>
        <span className="text-xs text-muted">{photos === 0 ? "At least one photo is needed." : note.trim().length < 10 ? "Say what was done." : "Someone else will verify it."}</span>
      </div>
      <ActError text={send.errorText} />
    </div>
  );
}
