import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Cpu,
  ShieldAlert,
  ShieldCheck,
  ShieldQuestion,
  Users,
  XCircle,
} from "lucide-react";
import type { EvidenceStatus, GrievanceStatus, PriorityTier } from "../../lib/grievanceTypes";

const STATUS_STYLE: Record<GrievanceStatus, string> = {
  Submitted: "bg-paper-2 text-ink border-rule-2",
  "Under Review": "bg-accent-soft text-accent border-accent/30",
  Assigned: "bg-accent-soft text-accent border-accent/40",
  "In Progress": "bg-[#FFF3DC] text-[#7A4A0B] border-[#E9C98B]",
  Resolved: "bg-[#E6F2EB] text-ok border-ok/30",
  Rejected: "bg-[#FBEAEA] text-warn border-warn/30",
};

export function StatusBadge({ status }: { status: GrievanceStatus }) {
  const Icon =
    status === "Resolved"
      ? CheckCircle2
      : status === "Rejected"
        ? XCircle
        : status === "In Progress"
          ? Clock
          : ShieldCheck;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-sm border text-xs font-medium whitespace-nowrap ${STATUS_STYLE[status]}`}>
      <Icon size={12} aria-hidden />
      {status}
    </span>
  );
}

const PRIORITY_STYLE: Record<PriorityTier, { dot: string; box: string }> = {
  Critical: { dot: "#8C1D18", box: "bg-[#FBEAEA] text-warn border-warn/30" },
  High: { dot: "#C2562A", box: "bg-[#FCEEE7] text-[#9A3A15] border-[#C2562A]/30" },
  Medium: { dot: "#DE9A4A", box: "bg-[#FFF5E2] text-[#7A4A0B] border-[#DE9A4A]/40" },
  Low: { dot: "#6F6C63", box: "bg-paper-2 text-ink-2 border-rule-2" },
};

export function PriorityBadge({ score, tier }: { score: number; tier: PriorityTier }) {
  const st = PRIORITY_STYLE[tier];
  return (
    <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-sm border text-xs font-medium whitespace-nowrap ${st.box}`}>
      <span className="inline-block size-2 rounded-full" style={{ background: st.dot }} aria-hidden />
      <span className="num font-semibold">{score}</span>
      <span>{tier}</span>
    </span>
  );
}

const EVIDENCE_STYLE: Record<EvidenceStatus, { cls: string; Icon: typeof ShieldCheck }> = {
  Verified: { cls: "bg-[#E6F2EB] text-ok border-ok/30", Icon: ShieldCheck },
  "Needs Review": { cls: "bg-[#FFF5E2] text-[#7A4A0B] border-[#DE9A4A]/40", Icon: ShieldQuestion },
  Flagged: { cls: "bg-[#FBEAEA] text-warn border-warn/30", Icon: ShieldAlert },
  "No Evidence": { cls: "bg-paper-2 text-muted border-rule", Icon: ShieldQuestion },
};

export function EvidenceBadge({ status }: { status: EvidenceStatus }) {
  const { cls, Icon } = EVIDENCE_STYLE[status];
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-sm border text-xs font-medium whitespace-nowrap ${cls}`}>
      <Icon size={12} aria-hidden />
      {status}
    </span>
  );
}

export function EscalationBadge({ reason }: { reason?: string }) {
  return (
    <span
      title={reason}
      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-sm border border-warn/40 bg-[#FBEAEA] text-warn text-xs font-medium whitespace-nowrap"
    >
      <AlertTriangle size={12} aria-hidden />
      Escalated / Overdue
    </span>
  );
}

export function ClusterBadge({ count }: { count: number }) {
  return (
    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-sm border border-accent/30 bg-accent-soft text-accent text-2xs font-medium num whitespace-nowrap">
      <Users size={11} aria-hidden />
      {count} citizen{count === 1 ? "" : "s"}
    </span>
  );
}

export function MockAIBadge({ label = "Simulated AI" }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-sm border border-rule-2 bg-paper-2 text-muted text-2xs font-medium whitespace-nowrap">
      <Cpu size={11} aria-hidden />
      {label}
    </span>
  );
}
