import {
  AlertTriangle,
  Bell,
  Camera,
  CheckCircle2,
  Clock,
  Info,
  MapPin,
  Plus,
  RotateCcw,
  ShieldAlert,
  Truck,
  Upload,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { MiniMapPicker } from "../components/MiniMapPicker";
import { EmergencyMap } from "../components/emergency/EmergencyMap";
import { dateTime } from "../lib/format";
import {
  EMERGENCY_TYPES,
  getEscalationStatus,
  recommendTeamForIncident,
} from "../lib/emergencyEngine";
import { useEmergencyStore } from "../lib/emergencyStore";
import {
  EMERGENCY_WORKFLOW,
  type EmergencyIncidentType,
  type EmergencyLifecycleStatus,
  type EmergencySeverity,
} from "../lib/emergencyTypes";

const SEV_BADGE: Record<EmergencySeverity, string> = {
  Critical: "bg-red-50 text-[#B91C1C] border-red-300",
  High: "bg-amber-50 text-[#B45309] border-amber-300",
  Medium: "bg-sky-50 text-[#1769AA] border-sky-200",
  Low: "bg-slate-100 text-slate-700 border-slate-300",
};

type ViewTab = "operations" | "dispatch";

export function EmergencyResponsePage() {
  const {
    incidents,
    teams,
    notifications,
    registerEmergency,
    assignTeam,
    advanceLifecycle,
    dismissNotification,
    resetEmergencyDemo,
  } = useEmergencyStore();

  const [tab, setTab] = useState<ViewTab>("operations");
  const [selectedId, setSelectedId] = useState<string>(incidents[0]?.id ?? "");
  const [sevFilter, setSevFilter] = useState<EmergencySeverity | "All">("All");
  const [typeFilter, setTypeFilter] = useState<EmergencyIncidentType | "All">("All");
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Register Emergency Modal State
  const [showRegister, setShowRegister] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newType, setNewType] = useState<EmergencyIncidentType>("Road Collapse");
  const [newSeverity, setNewSeverity] = useState<EmergencySeverity>("Critical");
  const [newLocation, setNewLocation] = useState("Kottara Chowki Flyover Ramp");
  const [newZone, setNewZone] = useState("Kottara");
  const [newLonlat, setNewLonlat] = useState<[number, number]>([74.8384, 12.9041]);
  const [newDesc, setNewDesc] = useState("");
  const [newAffected, setNewAffected] = useState(3500);
  const [newBeforePhoto, setNewBeforePhoto] = useState<string | undefined>(undefined);
  const newPhotoRef = useRef<HTMLInputElement>(null);

  // Closure Verification State
  const [closureNote, setClosureNote] = useState("");
  const [closurePhoto, setClosurePhoto] = useState<string | undefined>(undefined);
  const [closureError, setClosureError] = useState<string | null>(null);
  const closurePhotoRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  const kpis = useMemo(() => {
    const active = incidents.filter((i) => i.status !== "Resolved" && i.status !== "Verified Closure");
    const critical = active.filter((i) => i.severity === "Critical").length;
    const deployedTeams = teams.filter((t) => t.availability === "Deployed").length;
    const awaiting = active.filter((i) => !i.assignedTeamId).length;
    const resolved = incidents.filter((i) => i.status === "Resolved" || i.status === "Verified Closure").length;
    return {
      active: active.length,
      critical,
      deployedTeams,
      awaiting,
      avgResponseMin: 18,
      resolved,
    };
  }, [incidents, teams]);

  const filteredIncidents = useMemo(
    () =>
      incidents.filter((i) => {
        if (sevFilter !== "All" && i.severity !== sevFilter) return false;
        if (typeFilter !== "All" && i.type !== typeFilter) return false;
        return true;
      }),
    [incidents, sevFilter, typeFilter],
  );

  const selected = incidents.find((i) => i.id === selectedId) ?? filteredIncidents[0] ?? null;
  const selectedEsc = selected ? getEscalationStatus(selected, nowMs) : null;
  const recommendedTeam = selected ? recommendTeamForIncident(selected, teams) : null;

  const handleRegister = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newDesc.trim()) return;
    const created = registerEmergency({
      title: newTitle,
      type: newType,
      severity: newSeverity,
      locationName: newLocation,
      zone: newZone,
      lonlat: newLonlat,
      description: newDesc,
      affectedPeople: newAffected,
      safetyExposureRating: newSeverity === "Critical" ? 5 : newSeverity === "High" ? 4 : 3,
      infraImportanceRating: 4,
      accessibilityRating: 4,
      beforePhotoUrl: newBeforePhoto,
    });
    setSelectedId(created.id);
    setShowRegister(false);
    setNewTitle("");
    setNewDesc("");
    setNewBeforePhoto(undefined);
  };

  const handleLifecycleChange = (nextStatus: EmergencyLifecycleStatus) => {
    if (!selected) return;
    setClosureError(null);
    const res = advanceLifecycle(
      selected.id,
      nextStatus,
      "Command Center Duty Officer",
      closureNote,
      closurePhoto,
    );
    if (!res.ok) {
      setClosureError(res.error);
      return;
    }
    setClosureNote("");
    setClosurePhoto(undefined);
  };

  return (
    <div className="h-full overflow-y-auto bg-[#F4F6F8] text-[#142B43]">
      <div className="max-w-[1480px] mx-auto px-4 md:px-6 py-4 flex flex-col gap-4">
        {/* Honest Demo Notice + Header */}
        <div className="bg-[#142B43] text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-2">
            <Info size={14} className="text-[#5EEAD4] shrink-0" />
            <span>
              <strong>Emergency Command Demonstration (Sample Data):</strong> Priority scores, dispatch, and SLA timers operate on local session data and are not connected to live 112/CAD telemetry.
            </span>
          </span>
          <button
            type="button"
            onClick={resetEmergencyDemo}
            className="inline-flex items-center gap-1 px-2.5 py-1 bg-white/10 hover:bg-white/20 text-white rounded-sm"
          >
            <RotateCcw size={12} /> Reset Demo
          </button>
        </div>

        {/* Title & Primary Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-[#142B43]">
              Emergency Response Command Center
            </h1>
            <p className="text-xs text-slate-600 mt-0.5">
              Real-time infrastructure incident triage, GIS hazard mapping, team dispatch, and SLA escalation.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex border border-slate-300 bg-white rounded-sm overflow-hidden text-xs">
              <button
                type="button"
                onClick={() => setTab("operations")}
                className={`px-3 py-1.5 font-semibold ${
                  tab === "operations" ? "bg-[#142B43] text-white" : "text-[#142B43] hover:bg-slate-50"
                }`}
              >
                Command Map &amp; Queue
              </button>
              <button
                type="button"
                onClick={() => setTab("dispatch")}
                className={`px-3 py-1.5 font-semibold border-l border-slate-300 ${
                  tab === "dispatch" ? "bg-[#142B43] text-white" : "text-[#142B43] hover:bg-slate-50"
                }`}
              >
                Response Teams ({teams.length})
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowRegister(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-sm bg-[#B91C1C] text-white text-xs font-semibold hover:bg-[#991B1B]"
            >
              <Plus size={14} /> Register Emergency
            </button>
          </div>
        </div>

        {/* In-App Critical Alerts Strip */}
        {notifications.length > 0 && (
          <section aria-label="Active emergency alerts" className="flex flex-col gap-1.5">
            {notifications.slice(0, 2).map((n) => (
              <div
                key={n.id}
                className={`px-3.5 py-2 border flex items-center justify-between gap-3 text-xs ${
                  n.level === "critical"
                    ? "bg-red-50 border-red-300 text-[#B91C1C]"
                    : n.level === "warning"
                      ? "bg-amber-50 border-amber-300 text-[#B45309]"
                      : "bg-white border-slate-300 text-[#142B43]"
                }`}
              >
                <div className="flex items-center gap-2">
                  <Bell size={13} className="shrink-0" />
                  <span className="font-medium">{n.message}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedId(n.incidentId);
                      setTab("operations");
                    }}
                    className="underline font-semibold ml-1"
                  >
                    Inspect
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => dismissNotification(n.id)}
                  aria-label="Dismiss alert"
                  className="p-0.5 hover:opacity-70"
                >
                  <X size={13} />
                </button>
              </div>
            ))}
          </section>
        )}

        {/* 6 Command Dashboard KPIs */}
        <section className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
          <KpiBox label="Active Emergencies" value={String(kpis.active)} tone="navy" />
          <KpiBox label="Critical Incidents" value={String(kpis.critical)} tone="red" />
          <KpiBox label="Teams Deployed" value={`${kpis.deployedTeams}/${teams.length}`} tone="navy" />
          <KpiBox label="Awaiting Response" value={String(kpis.awaiting)} tone="amber" />
          <KpiBox label="Avg Response Time" value={`${kpis.avgResponseMin} min`} note="Sample baseline" tone="navy" />
          <KpiBox label="Resolved Emergencies" value={String(kpis.resolved)} tone="teal" />
        </section>

        {tab === "operations" ? (
          <>
            {/* Interactive GIS Map + Incident Information Panel */}
            <div className="grid grid-cols-1 lg:grid-cols-[1fr_430px] gap-4 items-start">
              <EmergencyMap
                incidents={filteredIncidents}
                teams={teams}
                selectedId={selected?.id ?? null}
                onSelectIncident={(id) => setSelectedId(id)}
                className="h-[440px] border border-slate-300"
              />

              {/* Selected Incident Inspector */}
              <aside className="bg-white border border-slate-300 p-4 flex flex-col gap-3.5 max-h-[440px] overflow-y-auto">
                {selected && selectedEsc ? (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-200">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold tabular-nums">{selected.id}</span>
                        <span className={`px-2 py-0.5 border text-[11px] font-semibold ${SEV_BADGE[selected.severity]}`}>
                          {selected.severity}
                        </span>
                        <span className="text-[11px] font-semibold px-2 py-0.5 bg-slate-100 border border-slate-300">
                          {selected.status}
                        </span>
                      </div>
                      <span className="text-xs font-bold text-[#B91C1C] tabular-nums">
                        Priority {selected.priority.score}/100
                      </span>
                    </div>

                    <div>
                      <h2 className="text-sm font-bold text-[#142B43]">{selected.title}</h2>
                      <p className="text-xs text-slate-600 mt-1">{selected.description}</p>
                      <div className="text-[11px] text-slate-500 mt-1.5 flex items-center gap-1">
                        <MapPin size={12} /> {selected.locationName} ({selected.zone})
                      </div>
                    </div>

                    {/* Escalation & SLA Countdown */}
                    <div
                      className={`p-2.5 border text-xs flex items-center justify-between gap-2 ${
                        selectedEsc.overdue
                          ? "bg-red-50 border-red-300 text-[#B91C1C]"
                          : "bg-[#F4F6F8] border-slate-200 text-[#142B43]"
                      }`}
                    >
                      <span className="inline-flex items-center gap-1.5 font-semibold">
                        <Clock size={13} />
                        {selected.status === "Resolved" || selected.status === "Verified Closure"
                          ? "SLA Closed"
                          : selectedEsc.overdue
                            ? `OVERDUE by ${Math.abs(selectedEsc.remainingMinutes)} min`
                            : `${selectedEsc.remainingMinutes} min remaining`}
                      </span>
                      <span className="text-[11px] font-semibold">{selectedEsc.level}</span>
                    </div>

                    {/* Explainable Priority Factors */}
                    <div className="border border-slate-200 bg-[#F4F6F8] p-2.5 text-[11px]">
                      <div className="font-bold text-[#142B43] mb-1">Explainable Priority Recommendation (Rule-Based Demo)</div>
                      <p className="text-slate-600 leading-relaxed">{selected.priority.explanation}</p>
                    </div>

                    {/* Team Assignment / Reassignment */}
                    <div className="border-t border-slate-200 pt-3">
                      <div className="flex items-center justify-between text-xs mb-1.5">
                        <span className="font-bold">Assigned Response Team</span>
                        {recommendedTeam && !selected.assignedTeamId && (
                          <span className="text-[11px] text-[#1769AA] font-medium">
                            Recommended: {recommendedTeam.id}
                          </span>
                        )}
                      </div>
                      <div className="flex gap-2">
                        <select
                          value={selected.assignedTeamId ?? ""}
                          onChange={(e) => {
                            if (e.target.value) assignTeam(selected.id, e.target.value, "Command Center");
                          }}
                          aria-label="Assign response team"
                          className="flex-1 px-2.5 py-1.5 text-xs border border-slate-300 bg-white"
                        >
                          <option value="">Select team to dispatch...</option>
                          {teams.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name} ({t.availability})
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Lifecycle Workflow Controls */}
                    <div className="border-t border-slate-200 pt-3">
                      <div className="text-xs font-bold mb-1.5">Incident Lifecycle Workflow</div>
                      <div className="flex flex-wrap gap-1.5">
                        {EMERGENCY_WORKFLOW.map((st) => (
                          <button
                            key={st}
                            type="button"
                            onClick={() => handleLifecycleChange(st)}
                            className={`px-2 py-1 text-[11px] font-medium border ${
                              selected.status === st
                                ? "bg-[#142B43] text-white border-[#142B43]"
                                : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
                            }`}
                          >
                            {st}
                          </button>
                        ))}
                      </div>

                      {closureError && (
                        <p role="alert" className="text-[11px] text-[#B91C1C] mt-2 font-medium">
                          {closureError}
                        </p>
                      )}

                      {/* Resolution Notes & After-Repair Photo for Closure */}
                      {selected.status !== "Verified Closure" && (
                        <div className="mt-2.5 bg-[#F4F6F8] border border-slate-200 p-2.5 flex flex-col gap-2 text-xs">
                          <input
                            type="text"
                            value={closureNote}
                            onChange={(e) => setClosureNote(e.target.value)}
                            placeholder="Resolution notes (required before closure)..."
                            className="px-2.5 py-1.5 border border-slate-300 bg-white text-xs"
                          />
                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              ref={closurePhotoRef}
                              type="file"
                              accept="image/jpeg,image/png,image/webp"
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                if (f) setClosurePhoto(URL.createObjectURL(f));
                              }}
                              className="hidden"
                            />
                            <button
                              type="button"
                              onClick={() => closurePhotoRef.current?.click()}
                              className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-300 bg-white text-[11px] font-medium"
                            >
                              <Upload size={11} /> After-Repair Photo
                            </button>
                            <button
                              type="button"
                              onClick={() => setClosurePhoto("/images/hero-highway.jpg")}
                              className="text-[11px] text-[#1769AA] underline"
                            >
                              Use sample repair photo
                            </button>
                            {closurePhoto && <span className="text-[11px] text-[#168C83] font-medium">Photo ready</span>}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Evidence & Timeline */}
                    <div className="border-t border-slate-200 pt-3">
                      <div className="text-xs font-bold mb-2">Timestamped Activity Timeline</div>
                      <ol className="flex flex-col gap-2 text-[11px]">
                        {selected.timeline.map((ev) => (
                          <li key={ev.id} className="pl-3 border-l-2 border-slate-300">
                            <div className="flex justify-between text-slate-500">
                              <strong className="text-[#142B43]">{ev.actor}</strong>
                              <span className="tabular-nums">{dateTime(ev.timestamp)}</span>
                            </div>
                            <div className="text-slate-700">{ev.action}</div>
                          </li>
                        ))}
                      </ol>
                    </div>
                  </>
                ) : (
                  <p className="text-xs text-slate-500">Select an incident on the map or table.</p>
                )}
              </aside>
            </div>

            {/* Compact Operational Incidents Data Table */}
            <section className="bg-white border border-slate-300">
              <div className="px-4 py-2.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-sm font-bold">Active &amp; Historical Emergencies</h2>
                <div className="flex flex-wrap gap-2 text-xs">
                  <select
                    value={sevFilter}
                    onChange={(e) => setSevFilter(e.target.value as EmergencySeverity | "All")}
                    aria-label="Filter by severity"
                    className="px-2.5 py-1 border border-slate-300 bg-white"
                  >
                    <option value="All">All severities</option>
                    <option value="Critical">Critical</option>
                    <option value="High">High</option>
                    <option value="Medium">Medium</option>
                    <option value="Low">Low</option>
                  </select>
                  <select
                    value={typeFilter}
                    onChange={(e) => setTypeFilter(e.target.value as EmergencyIncidentType | "All")}
                    aria-label="Filter by incident type"
                    className="px-2.5 py-1 border border-slate-300 bg-white"
                  >
                    <option value="All">All incident types</option>
                    {EMERGENCY_TYPES.map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#F4F6F8] border-b border-slate-200 text-slate-600">
                      <th className="py-2.5 px-3 font-semibold">ID</th>
                      <th className="py-2.5 px-3 font-semibold">Incident &amp; Location</th>
                      <th className="py-2.5 px-3 font-semibold">Type</th>
                      <th className="py-2.5 px-3 font-semibold">Severity</th>
                      <th className="py-2.5 px-3 font-semibold">Priority</th>
                      <th className="py-2.5 px-3 font-semibold">Assigned Team</th>
                      <th className="py-2.5 px-3 font-semibold">Escalation / SLA</th>
                      <th className="py-2.5 px-3 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredIncidents.map((inc) => {
                      const esc = getEscalationStatus(inc, nowMs);
                      const tm = teams.find((t) => t.id === inc.assignedTeamId);
                      return (
                        <tr
                          key={inc.id}
                          onClick={() => setSelectedId(inc.id)}
                          className={`cursor-pointer ${
                            inc.id === selected?.id ? "bg-sky-50/70" : "hover:bg-[#F4F6F8]"
                          }`}
                        >
                          <td className="py-2.5 px-3 font-bold tabular-nums whitespace-nowrap">{inc.id}</td>
                          <td className="py-2.5 px-3">
                            <div className="font-semibold text-[#142B43]">{inc.title}</div>
                            <div className="text-slate-500">{inc.locationName}</div>
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">{inc.type}</td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <span className={`px-2 py-0.5 border font-semibold ${SEV_BADGE[inc.severity]}`}>
                              {inc.severity}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 font-bold tabular-nums">{inc.priority.score}/100</td>
                          <td className="py-2.5 px-3">{tm ? tm.name : <span className="text-[#B45309] font-medium">Unassigned</span>}</td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            {esc.overdue ? (
                              <span className="inline-flex items-center gap-1 text-[#B91C1C] font-semibold">
                                <AlertTriangle size={12} /> {esc.level}
                              </span>
                            ) : (
                              <span className="text-slate-600">{esc.level}</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 font-semibold whitespace-nowrap">{inc.status}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        ) : (
          /* Emergency Team Dispatch Management Interface */
          <section className="bg-white border border-slate-300">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Truck size={16} className="text-[#142B43]" />
                <h2 className="text-sm font-bold">Emergency Response Teams &amp; Dispatch Allocation</h2>
              </div>
              <span className="text-xs text-slate-500">Demo Dispatch Interface</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F4F6F8] border-b border-slate-200 text-slate-600">
                    <th className="py-2.5 px-4 font-semibold">Team ID &amp; Name</th>
                    <th className="py-2.5 px-4 font-semibold">Specialization</th>
                    <th className="py-2.5 px-4 font-semibold">Availability</th>
                    <th className="py-2.5 px-4 font-semibold">Operating Location</th>
                    <th className="py-2.5 px-4 font-semibold">Assigned Incidents</th>
                    <th className="py-2.5 px-4 font-semibold">Quick Dispatch</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {teams.map((tm) => (
                    <tr key={tm.id} className="hover:bg-[#F4F6F8]">
                      <td className="py-3 px-4">
                        <div className="font-bold text-[#142B43]">{tm.name}</div>
                        <div className="text-slate-500 tabular-nums">{tm.id}</div>
                      </td>
                      <td className="py-3 px-4 text-slate-700">{tm.specialization.join(", ")}</td>
                      <td className="py-3 px-4">
                        <span
                          className={`px-2 py-0.5 border font-semibold ${
                            tm.availability === "Deployed"
                              ? "bg-amber-50 text-[#B45309] border-amber-300"
                              : tm.availability === "Available"
                                ? "bg-teal-50 text-[#168C83] border-teal-200"
                                : "bg-slate-100 text-slate-700 border-slate-300"
                          }`}
                        >
                          {tm.availability}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-600">{tm.operatingLocation}</td>
                      <td className="py-3 px-4 tabular-nums font-medium">
                        {tm.assignedIncidentIds.length > 0 ? tm.assignedIncidentIds.join(", ") : "None"}
                      </td>
                      <td className="py-3 px-4">
                        <select
                          defaultValue=""
                          onChange={(e) => {
                            if (e.target.value) assignTeam(e.target.value, tm.id, "Dispatch Desk");
                            e.target.value = "";
                          }}
                          aria-label={`Dispatch ${tm.name} to incident`}
                          className="px-2 py-1 border border-slate-300 bg-white"
                        >
                          <option value="">Assign to incident...</option>
                          {incidents
                            .filter((i) => i.status !== "Resolved" && i.status !== "Verified Closure")
                            .map((i) => (
                              <option key={i.id} value={i.id}>
                                {i.id} ({i.severity} {i.type})
                              </option>
                            ))}
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>

      {/* Register New Emergency Modal */}
      {showRegister && (
        <div className="fixed inset-0 z-50 bg-[#142B43]/60 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-300 w-full max-w-2xl max-h-[90vh] overflow-y-auto p-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div className="flex items-center gap-2 font-bold text-sm text-[#142B43]">
                <ShieldAlert size={16} className="text-[#B91C1C]" />
                <span>Register New Infrastructure Emergency</span>
              </div>
              <button type="button" onClick={() => setShowRegister(false)} aria-label="Close modal">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleRegister} className="mt-4 flex flex-col gap-3.5 text-xs">
              <div>
                <label htmlFor="emg-title" className="block font-semibold mb-1">Emergency Title *</label>
                <input
                  id="emg-title"
                  required
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g. Culvert wing-wall collapse on NH-66"
                  className="w-full px-3 py-2 border border-slate-300"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="emg-type" className="block font-semibold mb-1">Incident Type</label>
                  <select
                    id="emg-type"
                    value={newType}
                    onChange={(e) => setNewType(e.target.value as EmergencyIncidentType)}
                    className="w-full px-2.5 py-2 border border-slate-300 bg-white"
                  >
                    {EMERGENCY_TYPES.map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="emg-sev" className="block font-semibold mb-1">Severity</label>
                  <select
                    id="emg-sev"
                    value={newSeverity}
                    onChange={(e) => setNewSeverity(e.target.value as EmergencySeverity)}
                    className="w-full px-2.5 py-2 border border-slate-300 bg-white"
                  >
                    <option value="Critical">Critical (45m SLA)</option>
                    <option value="High">High (2h SLA)</option>
                    <option value="Medium">Medium (6h SLA)</option>
                    <option value="Low">Low (24h SLA)</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="emg-aff" className="block font-semibold mb-1">Est. Affected People</label>
                  <input
                    id="emg-aff"
                    type="number"
                    min={10}
                    value={newAffected}
                    onChange={(e) => setNewAffected(Number(e.target.value))}
                    className="w-full px-2.5 py-2 border border-slate-300 tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="emg-loc" className="block font-semibold mb-1">Location / Corridor *</label>
                  <input
                    id="emg-loc"
                    required
                    type="text"
                    value={newLocation}
                    onChange={(e) => setNewLocation(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300"
                  />
                </div>
                <div>
                  <label htmlFor="emg-zone" className="block font-semibold mb-1">Zone / Ward</label>
                  <input
                    id="emg-zone"
                    type="text"
                    value={newZone}
                    onChange={(e) => setNewZone(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300"
                  />
                </div>
              </div>

              <div>
                <span className="block font-semibold mb-1">Pin Incident Location on Map</span>
                <MiniMapPicker
                  lonlat={newLonlat}
                  onMove={(lng, lat) => setNewLonlat([lng, lat])}
                  className="w-full h-40 border border-slate-300 overflow-hidden"
                />
              </div>

              <div>
                <label htmlFor="emg-desc" className="block font-semibold mb-1">Description *</label>
                <textarea
                  id="emg-desc"
                  required
                  rows={2}
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Describe structural failure, traffic obstruction, or public safety hazard..."
                  className="w-full px-3 py-2 border border-slate-300"
                />
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <input
                  ref={newPhotoRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) setNewBeforePhoto(URL.createObjectURL(f));
                  }}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => newPhotoRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 bg-[#F4F6F8] font-medium"
                >
                  <Camera size={13} /> Attach Photo Evidence
                </button>
                {newBeforePhoto && (
                  <span className="inline-flex items-center gap-1 text-[#168C83] font-medium">
                    <CheckCircle2 size={13} /> Evidence attached
                  </span>
                )}
              </div>

              <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowRegister(false)}
                  className="px-4 py-2 border border-slate-300 font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-[#B91C1C] text-white font-semibold hover:bg-[#991B1B]"
                >
                  Log Emergency Incident
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function KpiBox({
  label,
  value,
  note,
  tone,
}: {
  label: string;
  value: string;
  note?: string;
  tone: "navy" | "red" | "amber" | "teal";
}) {
  const cls =
    tone === "red"
      ? "text-[#B91C1C]"
      : tone === "amber"
        ? "text-[#B45309]"
        : tone === "teal"
          ? "text-[#168C83]"
          : "text-[#142B43]";
  return (
    <div className="bg-white border border-slate-300 px-3.5 py-3">
      <div className="text-[11px] font-medium text-slate-500">{label}</div>
      <div className={`text-xl font-bold mt-0.5 tabular-nums ${cls}`}>{value}</div>
      {note && <div className="text-[10px] text-slate-400">{note}</div>}
    </div>
  );
}
