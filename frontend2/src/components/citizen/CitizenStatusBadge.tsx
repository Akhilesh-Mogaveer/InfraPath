import type { CitizenReportSeverity, CitizenReportStatus } from "../../lib/citizenStore";

const STATUS_CLS: Record<CitizenReportStatus, string> = {
  Submitted: "bg-slate-100 text-slate-700 border-slate-300",
  "Under Inspection": "bg-sky-50 text-[#1769AA] border-sky-200",
  Assigned: "bg-indigo-50 text-indigo-700 border-indigo-200",
  "In Progress": "bg-amber-50 text-amber-800 border-amber-200",
  Resolved: "bg-teal-50 text-[#168C83] border-teal-200",
};

export function CitizenStatusBadge({ status }: { status: CitizenReportStatus }) {
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-sm border text-xs font-medium whitespace-nowrap ${STATUS_CLS[status]}`}>
      {status}
    </span>
  );
}

const SEV_CLS: Record<CitizenReportSeverity, string> = {
  High: "text-red-700 bg-red-50 border-red-200",
  Medium: "text-amber-800 bg-amber-50 border-amber-200",
  Low: "text-slate-700 bg-slate-100 border-slate-200",
};

export function CitizenSeverityBadge({ severity }: { severity: CitizenReportSeverity }) {
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-sm border text-[11px] font-medium whitespace-nowrap ${SEV_CLS[severity]}`}>
      {severity} Severity
    </span>
  );
}
