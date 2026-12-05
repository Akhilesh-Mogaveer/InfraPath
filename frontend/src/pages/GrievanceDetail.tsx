/** One grievance: where and what it is, why it ranks where it does, what has been done, and the next step. */
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ContribBar } from "../components/ContribBar";
import { Card, PageHeader } from "../components/Layout";
import { HowButton } from "../components/LiveCalc";
import { ScoreCalc } from "../components/Calcs";
import { MiniMapPicker } from "../components/MiniMapPicker";
import { ActError, AREA, Btn, Due, Field, INPUT, Pill, Timeline, useAct, useCanAct } from "../components/Ops";
import { ProofCard, ProofUploader } from "../components/proof/ProofParts";
import { ErrorNote, Skel } from "../components/States";
import { ops, type GrievanceDetail, type GrievanceStatus } from "../lib/api";
import { ago, dateTime, int, pct } from "../lib/format";

const REFRESH = [["ops-grievance"], ["ops-grievances"], ["ops-analytics"], ["ops-proofs"]];

export function GrievanceDetailPage() {
  const { id = "" } = useParams();
  const q = useQuery({ queryKey: ["ops-grievance", id], queryFn: () => ops.grievance(id) });
  const [how, setHow] = useState(false);
  const [allReports, setAllReports] = useState(false);
  const g = q.data;

  return (
    <div className="max-w-7xl mx-auto px-8 py-7 flex flex-col gap-6">
      <Link to="/grievances" className="inline-flex items-center gap-1.5 text-sm font-medium text-accent hover:underline w-fit"><ArrowLeft size={15} aria-hidden /> All grievances</Link>
      {q.error ? <ErrorNote error={q.error} onRetry={() => q.refetch()} /> : !g ? <Skel h={180} /> : (
        <>
          <PageHeader title={g.title}
            sub={<>{g.id}, {g.department}, opened {ago(g.created_at)}, {int(g.report_count)} report{g.report_count === 1 ? "" : "s"}, {int(g.corroborating)} trusted</>}>
            <Pill>{g.status}</Pill>
            <Pill>{`${g.priority} priority`}</Pill>
          </PageHeader>

          <div className="grid grid-cols-12 gap-5 items-start">
            <div className="col-span-12 lg:col-span-7 flex flex-col gap-5">
              <Card title="Why it ranks here" aside={<HowButton onClick={() => setHow(true)} label="How it's scored" name={`How ${g.asset_id} is scored`} />}>
                <div className="p-4 flex flex-col gap-4">
                  <div className="flex flex-wrap items-baseline gap-x-6 gap-y-2">
                    <p><span className="text-[28px] font-bold num">{g.index}</span><span className="text-sm text-muted"> Priority index</span></p>
                    {g.rank && <p className="text-sm text-ink-2 num">Rank {g.rank} in the queue</p>}
                    <p className="text-sm text-ink-2 num">Evidence {pct(g.evidence)}</p>
                    {g.escalated && <Pill tone="accent">Rain escalated</Pill>}
                  </div>
                  {g.reason && <p className="text-sm text-ink-2">{g.reason}</p>}
                  <ContribBar c={g.contributions} />
                  <Link to={`/?asset=${g.asset_id}`} className="text-sm font-semibold text-accent hover:underline w-fit">Open {g.asset_id} on the briefing map</Link>
                </div>
              </Card>

              <Card title="Reports from citizens" aside={`${int(g.reports.length)}, newest first`}>
                <ul className="divide-y divide-rule">
                  {(allReports ? [...g.reports].reverse() : [...g.reports].reverse().slice(0, 4)).map((r) => (
                    <li key={r.id} className="px-4 py-3 flex gap-3">
                      {r.photo_url ? <img src={r.photo_url} alt={`Photo with report ${r.id}`} className="w-16 h-12 object-cover rounded border border-rule shrink-0" />
                        : <span className="w-16 h-12 rounded bg-paper-2 shrink-0 grid place-items-center text-2xs text-muted">No photo</span>}
                      <div className="min-w-0 text-sm">
                        <p className="font-medium num">{r.id} <span className="text-muted font-normal">{dateTime(r.at)}</span></p>
                        <p className="text-xs text-muted num">Severity {r.severity.toFixed(1)} of 5{r.trust != null ? `, trust ${pct(r.trust)}` : ""}</p>
                        {r.note && <p className="text-ink-2 mt-0.5">{r.note}</p>}
                      </div>
                    </li>
                  ))}
                </ul>
                {g.reports.length > 4 && (
                  <div className="px-4 py-2.5 border-t border-rule">
                    <Btn kind="quiet" onClick={() => setAllReports((v) => !v)}>{allReports ? "Show the latest 4" : `Show all ${int(g.reports.length)} reports`}</Btn>
                  </div>
                )}
              </Card>

              {g.inspections.length > 0 && (
                <Card title="Field inspections">
                  <ul className="divide-y divide-rule">
                    {g.inspections.map((i) => (
                      <li key={i.id} className="px-4 py-3 flex items-center gap-3 text-sm">
                        {i.photo_url && <img src={i.photo_url} alt={`Inspection ${i.id}`} className="w-16 h-12 object-cover rounded border border-rule" />}
                        <span className="flex-1"><span className="font-medium">{i.id}</span> <span className="text-muted">by {i.actor}, {ago(i.created_at)}</span></span>
                        <span className="num">{i.severity.toFixed(1)} of 5</span>
                        {i.quality.usable ? <Pill tone="ok">Usable</Pill> : <Pill tone="bad">{i.quality.issues.join(", ")}</Pill>}
                      </li>
                    ))}
                  </ul>
                </Card>
              )}
            </div>

            <div className="col-span-12 lg:col-span-5 flex flex-col gap-5">
              <Card title="Where">
                <MiniMapPicker lonlat={g.lonlat} interactive={false} className="h-48" />
                <p className="px-4 py-3 text-sm text-ink-2">{g.asset_name}</p>
              </Card>
              <div data-tour="handling"><Card title="Handling">
                <dl className="p-4 grid grid-cols-2 gap-3 text-sm">
                  <div><dt className="text-xs text-muted">Officer</dt><dd className="font-medium">{g.officer ?? "Nobody yet"}</dd></div>
                  <div><dt className="text-xs text-muted">Assign by ({g.sla_hours} h SLA)</dt>
                    <dd className="font-medium num">{g.assigned_at ? (g.assigned_late ? <span className="text-warn">Assigned late</span> : "Assigned in time") : <Due at={g.deadline} done={g.status === "Resolved" || g.status === "Rejected"} />}</dd></div>
                </dl>
                <Actions g={g} />
              </Card></div>
              <div data-tour="proof"><ProofOfWork g={g} /></div>
              <Card title="History"><Timeline items={g.history} /></Card>
            </div>
          </div>
          <ScoreCalc id={g.asset_id} open={how} onClose={() => setHow(false)} />
        </>
      )}
    </div>
  );
}

const LABEL: Partial<Record<GrievanceStatus, string>> = {
  "Under Review": "Start review", "In Progress": "Start work", Rejected: "Reject",
};

function Actions({ g }: { g: GrievanceDetail }) {
  const can = useCanAct();
  const [officer, setOfficer] = useState(g.officer ?? g.officers[0]);
  const [note, setNote] = useState("");
  const assign = useAct(() => ops.assign(g.id, officer, note), REFRESH, () => setNote(""));
  const status = useAct((s: GrievanceStatus) => ops.setStatus(g.id, s, note), REFRESH, () => setNote(""));
  if (!can) return null;
  const moves = g.next_statuses.filter((s) => s !== "Resolved" && s !== "Assigned");
  const err = assign.errorText ?? status.errorText;

  return (
    <div className="px-4 py-4 border-t border-rule bg-paper flex flex-col gap-4">
      {g.status !== "Resolved" && g.status !== "Rejected" && (
        <div className="flex items-end gap-2">
          <Field label={g.officer ? "Reassign to" : "Assign to"} htmlFor="g-officer">
            <select id="g-officer" className={INPUT} value={officer} onChange={(e) => setOfficer(e.target.value)}>
              {g.officers.map((o) => <option key={o}>{o}</option>)}
            </select>
          </Field>
          <Btn kind="line" busy={assign.isPending} onClick={() => assign.mutate(undefined)} disabled={officer === g.officer}>Assign</Btn>
        </div>
      )}
      {moves.length > 0 && (
        <Field label="Note" htmlFor="g-note" hint={moves.includes("Rejected") ? "A rejection needs a reason." : undefined}>
          <textarea id="g-note" rows={2} className={AREA} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      )}
      {g.status === "In Progress" && <p className="text-[13px] text-ink-2">To close this grievance, send proof of the work below. Someone else verifies it.</p>}
      <div className="flex flex-wrap gap-2">
        {moves.map((s) => (
          <Btn key={s} kind={s === "Rejected" ? "quiet" : "primary"} busy={status.isPending && status.variables === s}
            onClick={() => status.mutate(s)}>{g.status === "Resolved" || g.status === "Rejected" ? "Reopen" : LABEL[s] ?? `Move to ${s}`}</Btn>
        ))}
      </div>
      <ActError text={err} />
    </div>
  );
}

/** Proof of work: send it while the work is in progress; then see what the verifier decided. */
function ProofOfWork({ g }: { g: GrievanceDetail }) {
  const can = useCanAct();
  const proofs = [...g.proofs].reverse();
  const canSend = can && g.status === "In Progress" && g.proof_state !== "pending";
  if (!proofs.length && !canSend) return null;
  return (
    <Card title="Proof of work" aside={proofs.length ? `${proofs.length} sent` : undefined}>
      <div className="p-4 flex flex-col gap-5">
        {canSend && <ProofUploader caseId={g.id} refresh={REFRESH} returned={g.proof_state === "returned" ? proofs[0] : undefined} />}
        {proofs.map((p) => <div key={p.id} className="pt-4 first:pt-0 border-t first:border-t-0 border-rule"><ProofCard p={p} /></div>)}
      </div>
    </Card>
  );
}
