/** Ready-made live calculations, one per engine, each fetching fresh figures when opened. */
import { useQueryClient } from "@tanstack/react-query";
import { api, type CaseEvidenceReportItem, type WorkPackage } from "../lib/api";
import { equityPlan, ledgerPlan, packagePlan, reportTrustPlan, scorePlan } from "../lib/calcs";
import { LiveCalc } from "./LiveCalc";

type Open = { open: boolean; onClose: () => void };

export function ScoreCalc({ id, open, onClose }: Open & { id: string }) {
  return (
    <LiveCalc open={open} onClose={onClose} title={`How ${id}'s Priority index is worked out`}
      sub="Replayed with this job's real figures, then checked against the ranking engine"
      fetchLabel={`Fetch ${id}'s record, reports and forecast`}
      load={() => Promise.all([api.explain(id), api.asset(id)])}
      build={([e, a]) => scorePlan(e, a)} />
  );
}

/** Runs the real solver with the given settings (the same as pressing Compute package) and shows the result live. */
export function PackageCalc({ open, onClose, run }: Open & { run: () => Promise<WorkPackage> }) {
  return (
    <LiveCalc open={open} onClose={onClose} title="How the work package is chosen"
      sub="Runs the solver now with your settings and shows what it chose and why"
      fetchLabel="Send the settings to the solver"
      load={run} build={(p, ms) => packagePlan(p, ms)} />
  );
}

export function TrustCalc({ caseId, report, open, onClose }: Open & { caseId: string; report: CaseEvidenceReportItem }) {
  return (
    <LiveCalc open={open} onClose={onClose} title={`How ${report.report_id} is trusted`}
      sub={`One of the reports on case ${caseId}`}
      fetchLabel={`Fetch the evidence for case ${caseId}`}
      load={() => api.caseEvidence(caseId).then((d) => d.reports.find((r) => r.report_id === report.report_id) ?? report)}
      build={(r) => reportTrustPlan(r)} />
  );
}

export function EquityCalc({ open, onClose }: Open) {
  return (
    <LiveCalc open={open} onClose={onClose} title="How silent wards are found"
      sub="Each zone's risk is compared with how much its residents report"
      fetchLabel="Fetch every zone's risk and report counts"
      load={() => Promise.all([api.equity(), api.policy()])}
      build={([d, p]) => equityPlan(d, p.weights.equity)} />
  );
}

export function LedgerCalc({ open, onClose }: Open) {
  const qc = useQueryClient();
  return (
    <LiveCalc open={open} onClose={() => { qc.invalidateQueries({ queryKey: ["overrides", "verify"] }); onClose(); }}
      title="Check the override ledger" sub="Recomputes every entry's SHA-256 on the server and walks the chain"
      fetchLabel="Recompute every entry's hash"
      load={api.verifyLedgerSteps} build={(d) => ledgerPlan(d)} />
  );
}
