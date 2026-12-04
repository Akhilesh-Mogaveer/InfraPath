import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  Clock,
  Layers,
  ShieldCheck,
  Upload,
  UserCheck,
  Users,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { MiniMapPicker } from "../components/MiniMapPicker";
import {
  ClusterBadge,
  EscalationBadge,
  EvidenceBadge,
  MockAIBadge,
  PriorityBadge,
  StatusBadge,
} from "../components/grievance/GrievanceBadges";
import { PriorityExplainCard } from "../components/grievance/PriorityExplainCard";
import { ago, dateTime } from "../lib/format";
import { DEPARTMENTS, GRIEVANCE_CATEGORIES } from "../lib/grievanceAI";
import { useGrievanceStore } from "../lib/grievanceStore";
import type { GrievanceCategory, GrievanceStatus } from "../lib/grievanceTypes";

const ALL_STATUSES: GrievanceStatus[] = [
  "Submitted",
  "Under Review",
  "Assigned",
  "In Progress",
  "Resolved",
  "Rejected",
];

export function GrievanceDetailPage() {
  const { id = "" } = useParams();
  const { grievances, updateStatus, assignComplaint, uploadAfterPhoto } = useGrievanceStore();

  const grievance = useMemo(
    () => grievances.find((g) => g.id.toLowerCase() === decodeURIComponent(id).toLowerCase()),
    [grievances, id],
  );

  const [statusNote, setStatusNote] = useState("");
  const [selectedDeptCat, setSelectedDeptCat] = useState<GrievanceCategory | "">("");
  const [selectedOfficer, setSelectedOfficer] = useState("");
  const [afterNote, setAfterNote] = useState("Repair completed and inspected on site.");
  const [afterPreview, setAfterPreview] = useState<string | null>(null);
  const afterInputRef = useRef<HTMLInputElement>(null);

  if (!grievance) {
    return (
      <div className="h-full overflow-y-auto bg-paper p-8">
        <div className="max-w-xl mx-auto bg-card border border-rule rounded-md p-6">
          <h1 className="text-lg font-semibold">Complaint ID &ldquo;{id}&rdquo; not found</h1>
          <p className="text-sm text-ink-2 mt-1">
            Verify the complaint tracking ID (for example, GRV-2041) or return to the grievance queue.
          </p>
          <Link
            to="/grievances"
            className="inline-flex items-center gap-1.5 mt-4 px-4 py-2 rounded-sm bg-ink text-paper text-sm font-medium"
          >
            <ArrowLeft size={14} /> Back to grievances
          </Link>
        </div>
      </div>
    );
  }

  const overdue = grievance.status !== "Resolved" && new Date(grievance.deadlineAt).getTime() < Date.now();
  const deptCat = (selectedDeptCat || grievance.category) as GrievanceCategory;
  const deptInfo = DEPARTMENTS[deptCat];

  const handleAfterFile = (file: File | undefined) => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setAfterPreview(url);
  };

  const submitAfterRepair = (markResolved: boolean) => {
    const url =
      afterPreview ??
      "data:image/svg+xml;utf8," +
        encodeURIComponent(
          `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360"><rect width="640" height="360" fill="#2F6B4A"/><text x="32" y="170" fill="#FAF8F4" font-family="sans-serif" font-size="24" font-weight="600">AFTER REPAIR VERIFICATION</text><text x="32" y="205" fill="#E6F2EB" font-family="monospace" font-size="14">${grievance.id} · ${grievance.locationName}</text></svg>`,
        );
    uploadAfterPhoto(
      grievance.id,
      url,
      afterNote.trim() || "Repair completed and verified.",
      grievance.assignedOfficer ?? "Field Administrator",
      markResolved,
    );
  };

  return (
    <div className="h-full overflow-y-auto bg-paper">
      <div className="max-w-[1320px] mx-auto px-4 md:px-6 py-5 flex flex-col gap-5">
        {/* Breadcrumb + Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link to="/grievances" className="inline-flex items-center gap-1.5 text-sm text-accent font-medium hover:underline">
            <ArrowLeft size={15} /> All grievances
          </Link>
          <span className="text-xs text-muted num">
            Tracking ID: <strong className="text-ink">{grievance.id}</strong> · Cluster {grievance.clusterId}
          </span>
        </div>

        <header className="bg-card border border-rule rounded-md p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status={grievance.status} />
                <PriorityBadge score={grievance.priority.score} tier={grievance.priority.tier} />
                <ClusterBadge count={grievance.affectedCitizens} />
                {(grievance.escalated || overdue) && grievance.status !== "Resolved" && (
                  <EscalationBadge reason={grievance.escalationReason} />
                )}
              </div>
              <h1 className="text-xl font-semibold mt-2.5 tracking-[-0.01em]">{grievance.title}</h1>
              <p className="text-sm text-ink-2 mt-1">{grievance.description}</p>
              <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted mt-3">
                <span>Location: <strong className="text-ink">{grievance.locationName}, {grievance.zone}</strong></span>
                <span>Category: <strong className="text-ink">{grievance.category}</strong></span>
                <span>Department: <strong className="text-ink">{grievance.department}</strong></span>
                <span>Officer: <strong className="text-ink">{grievance.assignedOfficer ?? "Unassigned"}</strong></span>
              </div>
            </div>

            <div className="bg-paper-2 border border-rule rounded-sm px-4 py-3 text-xs min-w-[230px]">
              <div className="flex items-center gap-1.5 text-muted">
                <Clock size={13} />
                <span>Resolution Deadline (SLA)</span>
              </div>
              <div className={`num font-semibold text-sm mt-1 ${overdue && grievance.status !== "Resolved" ? "text-warn" : "text-ink"}`}>
                {dateTime(grievance.deadlineAt)}
              </div>
              <div className="text-2xs text-ink-2 mt-0.5">
                {grievance.status === "Resolved"
                  ? `Resolved ${ago(grievance.updatedAt)}`
                  : overdue
                    ? "OVERDUE — Escalation active"
                    : `Submitted ${ago(grievance.createdAt)}`}
              </div>
            </div>
          </div>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-[1fr_400px] gap-5 items-start">
          {/* Left Column: Priority, Cluster Reports, Evidence & Before/After Photos */}
          <div className="flex flex-col gap-5">
            <PriorityExplainCard priority={grievance.priority} />

            {/* Duplicate Cluster & Supporting Citizen Reports */}
            <section className="bg-card border border-rule rounded-md p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-rule">
                <div className="flex items-center gap-2">
                  <Layers size={15} className="text-accent" />
                  <h2 className="text-sm font-semibold">
                    Duplicate Cluster {grievance.clusterId} — Supporting Citizen Reports ({grievance.reports.length})
                  </h2>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-medium text-accent num">
                  <Users size={13} /> {grievance.affectedCitizens} affected citizen{grievance.affectedCitizens === 1 ? "" : "s"}
                </span>
              </div>
              <p className="text-xs text-ink-2 mt-2.5">
                All corroborating citizen submissions within proximity and category are preserved as supporting evidence and directly raise the Affected Citizens priority factor.
              </p>

              <ul className="mt-3 flex flex-col gap-2.5">
                {grievance.reports.map((r, idx) => (
                  <li key={r.reportId} className="border border-rule rounded-sm p-3 bg-paper">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="num font-semibold">{r.reportId}</span>
                        <span className="font-medium text-ink">{r.citizenName}</span>
                        {idx === 0 && (
                          <span className="px-1.5 py-px rounded-sm bg-accent-soft text-accent text-2xs font-medium">
                            Primary Report
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <EvidenceBadge status={r.evidence.status} />
                        <span className="text-2xs text-muted">{ago(r.submittedAt)}</span>
                      </div>
                    </div>
                    <p className="text-xs text-ink-2 mt-1.5">{r.description}</p>
                    <div className="text-2xs text-muted mt-1.5 num">
                      GPS: {r.lonlat[1].toFixed(5)}° N, {r.lonlat[0].toFixed(5)}° E (±{r.gpsAccuracyM} m) · Evidence confidence: {Math.round(r.evidence.confidence * 100)}%
                    </div>
                    <ul className="mt-1.5 text-2xs text-ink-2 list-disc pl-4">
                      {r.evidence.reasons.map((reason, ri) => (
                        <li key={ri}>{reason}</li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            </section>

            {/* Before & After Repair Photographs */}
            <section className="bg-card border border-rule rounded-md p-4">
              <div className="flex items-center justify-between pb-3 border-b border-rule">
                <h2 className="text-sm font-semibold flex items-center gap-1.5">
                  <Camera size={15} /> Before &amp; After Repair Photographs
                </h2>
                {grievance.afterPhotoUrl && (
                  <span className="inline-flex items-center gap-1 text-xs text-ok font-medium">
                    <CheckCircle2 size={13} /> Repair verified
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-3">
                <div className="border border-rule rounded-sm p-2.5 bg-paper">
                  <div className="text-xs font-medium text-muted mb-2">Before Repair (Citizen Evidence)</div>
                  {grievance.beforePhotoUrl ? (
                    <img
                      src={grievance.beforePhotoUrl}
                      alt="Before repair condition"
                      className="w-full h-44 object-cover rounded-sm border border-rule"
                    />
                  ) : (
                    <div className="h-44 flex items-center justify-center text-xs text-muted bg-paper-2 rounded-sm">
                      No initial photograph attached
                    </div>
                  )}
                </div>

                <div className="border border-rule rounded-sm p-2.5 bg-paper">
                  <div className="text-xs font-medium text-muted mb-2">After Repair (Department Verification)</div>
                  {grievance.afterPhotoUrl ? (
                    <>
                      <img
                        src={grievance.afterPhotoUrl}
                        alt="After repair verification"
                        className="w-full h-44 object-cover rounded-sm border border-rule"
                      />
                      {grievance.afterPhotoNote && (
                        <p className="text-2xs text-ink-2 mt-1.5">{grievance.afterPhotoNote}</p>
                      )}
                    </>
                  ) : (
                    <div className="h-44 flex flex-col items-center justify-center gap-2 text-xs text-muted bg-paper-2 rounded-sm p-3 text-center">
                      <span>No after-repair photo uploaded yet.</span>
                      <input
                        ref={afterInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={(e) => handleAfterFile(e.target.files?.[0])}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => afterInputRef.current?.click()}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-sm border border-rule-2 bg-card text-ink hover:bg-paper"
                      >
                        <Upload size={12} /> Choose photo
                      </button>
                      {afterPreview && <span className="text-2xs text-ok">Photo selected — ready to submit below</span>}
                    </div>
                  )}
                </div>
              </div>

              {!grievance.afterPhotoUrl && (
                <div className="mt-3 pt-3 border-t border-rule flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={afterNote}
                    onChange={(e) => setAfterNote(e.target.value)}
                    placeholder="Completion note..."
                    className="flex-1 min-w-[200px] px-2.5 py-1.5 text-xs border border-rule-2 rounded-sm bg-paper"
                  />
                  <button
                    type="button"
                    onClick={() => submitAfterRepair(true)}
                    className="px-3 py-1.5 rounded-sm bg-ok text-paper text-xs font-medium hover:opacity-90"
                  >
                    Upload After-Photo &amp; Mark Resolved
                  </button>
                </div>
              )}
            </section>
          </div>

          {/* Right Column: Map, Admin Actions, AI Triage Info, Resolution History */}
          <aside className="flex flex-col gap-5">
            <div className="bg-card border border-rule rounded-md overflow-hidden">
              <MiniMapPicker lonlat={grievance.lonlat} interactive={false} className="w-full h-44" />
              <div className="p-3 text-xs border-t border-rule flex items-center justify-between">
                <span className="text-muted">Coordinates</span>
                <span className="num font-medium">
                  {grievance.lonlat[1].toFixed(5)}° N, {grievance.lonlat[0].toFixed(5)}° E
                </span>
              </div>
            </div>

            {/* Department & Officer Assignment */}
            <section className="bg-card border border-rule rounded-md p-4">
              <h2 className="text-sm font-semibold flex items-center gap-1.5 pb-2.5 border-b border-rule">
                <UserCheck size={15} /> Department &amp; Officer Assignment
              </h2>
              <div className="mt-3 flex flex-col gap-2.5 text-xs">
                <div>
                  <label htmlFor="dept-select" className="block text-muted mb-1">Department</label>
                  <select
                    id="dept-select"
                    value={deptCat}
                    onChange={(e) => {
                      setSelectedDeptCat(e.target.value as GrievanceCategory);
                      setSelectedOfficer("");
                    }}
                    className="w-full px-2.5 py-1.5 border border-rule-2 rounded-sm bg-paper"
                  >
                    {GRIEVANCE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>{DEPARTMENTS[c].name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="off-select" className="block text-muted mb-1">Responsible Officer</label>
                  <select
                    id="off-select"
                    value={selectedOfficer || grievance.assignedOfficer || ""}
                    onChange={(e) => setSelectedOfficer(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-rule-2 rounded-sm bg-paper"
                  >
                    <option value="">Select officer...</option>
                    {deptInfo.officers.map((o) => (
                      <option key={o} value={o}>{o}</option>
                    ))}
                  </select>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    assignComplaint(
                      grievance.id,
                      deptInfo.name,
                      selectedOfficer || deptInfo.officers[0],
                      "Control Desk Admin",
                    )
                  }
                  className="py-2 rounded-sm bg-accent text-paper font-medium hover:bg-accent-2"
                >
                  Save Assignment
                </button>
              </div>
            </section>

            {/* Status Workflow Controls */}
            <section className="bg-card border border-rule rounded-md p-4">
              <h2 className="text-sm font-semibold flex items-center gap-1.5 pb-2.5 border-b border-rule">
                <ShieldCheck size={15} /> Resolution Workflow Status
              </h2>
              <div className="grid grid-cols-2 gap-1.5 mt-3">
                {ALL_STATUSES.map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => updateStatus(grievance.id, st, "Control Desk Admin", statusNote.trim() || undefined)}
                    className={`px-2.5 py-1.5 text-xs rounded-sm border font-medium transition-colors ${
                      grievance.status === st
                        ? "bg-ink text-paper border-ink"
                        : "bg-paper text-ink-2 border-rule-2 hover:bg-paper-2"
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={statusNote}
                onChange={(e) => setStatusNote(e.target.value)}
                placeholder="Optional audit note for status change..."
                className="w-full mt-2.5 px-2.5 py-1.5 text-xs border border-rule-2 rounded-sm bg-paper"
              />
            </section>

            {/* AI Triage Summary */}
            <section className="bg-card border border-rule rounded-md p-4 text-xs">
              <div className="flex items-center justify-between pb-2 border-b border-rule">
                <span className="font-semibold">AI Triage Record</span>
                <MockAIBadge />
              </div>
              <div className="mt-2.5 flex flex-col gap-1">
                <div>
                  <span className="text-muted">Predicted:</span>{" "}
                  <span className="font-medium">{grievance.aiClassification.predictedCategory}</span>{" "}
                  <span className="num text-muted">({Math.round(grievance.aiClassification.confidence * 100)}%)</span>
                </div>
                {grievance.manualCategoryOverride && (
                  <div className="text-accent font-medium">Manually overridden to {grievance.category}</div>
                )}
                <p className="text-2xs text-ink-2 mt-1">{grievance.aiClassification.reasoning}</p>
              </div>
            </section>

            {/* Resolution History Timeline */}
            <section className="bg-card border border-rule rounded-md p-4">
              <h2 className="text-sm font-semibold pb-2.5 border-b border-rule">
                Resolution History &amp; Audit Trail
              </h2>
              <ol className="mt-3 flex flex-col gap-3">
                {grievance.history.map((ev) => (
                  <li key={ev.id} className="relative pl-4 border-l-2 border-rule-2 text-xs">
                    <span className="absolute -left-[5px] top-1 size-2 rounded-full bg-accent" aria-hidden />
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-medium text-ink">{ev.actor}</span>
                      <span className="text-2xs text-muted num">{dateTime(ev.timestamp)}</span>
                    </div>
                    <p className="text-ink-2 mt-0.5">{ev.action}</p>
                    {ev.note && <p className="text-2xs text-muted italic mt-0.5">&ldquo;{ev.note}&rdquo;</p>}
                  </li>
                ))}
              </ol>
            </section>
          </aside>
        </div>

        {(grievance.escalated || overdue) && grievance.status !== "Resolved" && (
          <div className="bg-[#FBEAEA] border border-warn/30 rounded-md p-3.5 flex items-center gap-2.5 text-xs text-warn">
            <AlertTriangle size={16} className="shrink-0" />
            <span>
              <strong>Escalation Alert:</strong>{" "}
              {grievance.escalationReason ?? "Complaint has exceeded its target SLA deadline and requires immediate supervisor review."}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
