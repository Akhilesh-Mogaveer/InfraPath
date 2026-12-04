import { ArrowLeft, Camera, CheckCircle2, Clock, MapPin } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { MiniMapPicker } from "../../components/MiniMapPicker";
import { CitizenPortalShell } from "../../components/citizen/CitizenPortalShell";
import { CitizenSeverityBadge, CitizenStatusBadge } from "../../components/citizen/CitizenStatusBadge";
import { dateTime } from "../../lib/format";
import { CITIZEN_TIMELINE_STEPS, useCitizenStore } from "../../lib/citizenStore";

export function CitizenReportDetailPage() {
  const { id = "" } = useParams();
  const reports = useCitizenStore((s) => s.reports);
  const report = reports.find((r) => r.id.toLowerCase() === decodeURIComponent(id).toLowerCase());

  if (!report) {
    return (
      <CitizenPortalShell>
        <div className="max-w-xl mx-auto bg-white border border-slate-200 rounded-sm p-6">
          <h1 className="text-lg font-semibold text-[#10243A]">Report &ldquo;{id}&rdquo; not found</h1>
          <p className="text-sm text-[#64748B] mt-1">
            Check the Report ID or return to My Reports.
          </p>
          <Link
            to="/citizen/reports"
            className="inline-flex items-center gap-1.5 mt-4 px-4 py-2 rounded-sm bg-[#10243A] text-white text-xs font-medium"
          >
            <ArrowLeft size={14} /> Back to My Reports
          </Link>
        </div>
      </CitizenPortalShell>
    );
  }

  const currentIdx = CITIZEN_TIMELINE_STEPS.indexOf(report.status);

  return (
    <CitizenPortalShell>
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link to="/citizen/reports" className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1769AA] hover:underline">
            <ArrowLeft size={14} /> Back to My Reports
          </Link>
          <span className="text-xs text-[#64748B] tabular-nums">
            Report ID: <strong className="text-[#10243A]">{report.id}</strong>
          </span>
        </div>

        {/* Summary Header */}
        <header className="bg-white border border-slate-200 rounded-sm p-5">
          <div className="flex flex-wrap items-center gap-2.5">
            <CitizenStatusBadge status={report.status} />
            <CitizenSeverityBadge severity={report.severity} />
            <span className="text-xs text-[#64748B]">Submitted {dateTime(report.submittedAt)}</span>
          </div>
          <h1 className="text-xl font-semibold text-[#10243A] mt-2">
            {report.damageType} — {report.locationName}
          </h1>
          <p className="text-sm text-[#1E293B] mt-1.5">{report.description}</p>
          <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap gap-x-6 gap-y-1 text-xs text-[#64748B]">
            <span>Department: <strong className="text-[#10243A]">{report.assignedDepartment}</strong></span>
            <span>Latest Update: <strong className="text-[#10243A]">{report.authorityUpdate}</strong></span>
          </div>
        </header>

        {/* 5-Step Status Timeline */}
        <section className="bg-white border border-slate-200 rounded-sm p-5">
          <h2 className="text-sm font-semibold text-[#10243A] mb-4">Resolution Status Timeline</h2>
          <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
            {CITIZEN_TIMELINE_STEPS.map((step, idx) => {
              const completed = idx <= currentIdx;
              const event = report.timeline.find((t) => t.status === step);
              return (
                <div
                  key={step}
                  className={`border rounded-sm p-3 ${
                    completed ? "border-[#168C83] bg-teal-50/40" : "border-slate-200 bg-[#F5F7FA]"
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className={completed ? "text-[#10243A]" : "text-[#64748B]"}>{step}</span>
                    {completed ? (
                      <CheckCircle2 size={14} className="text-[#168C83]" />
                    ) : (
                      <Clock size={14} className="text-slate-400" />
                    )}
                  </div>
                  {event ? (
                    <>
                      <p className="text-[11px] text-[#64748B] mt-1.5">{event.note}</p>
                      <p className="text-[10px] text-[#64748B] mt-1 tabular-nums">{dateTime(event.timestamp)}</p>
                    </>
                  ) : (
                    <p className="text-[11px] text-slate-400 mt-1.5">Pending</p>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Evidence Photos & Location Map */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Uploaded Evidence & Resolution Photo */}
          <section className="bg-white border border-slate-200 rounded-sm p-5 flex flex-col gap-4">
            <h2 className="text-sm font-semibold text-[#10243A] flex items-center gap-1.5">
              <Camera size={15} className="text-[#1769AA]" /> Evidence &amp; Resolution Photographs
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <div className="text-xs font-medium text-[#64748B] mb-1.5">Uploaded Citizen Evidence</div>
                {report.photoUrl ? (
                  <img
                    src={report.photoUrl}
                    alt={`Citizen evidence for ${report.id}`}
                    className="w-full h-44 object-cover rounded-sm border border-slate-200"
                  />
                ) : (
                  <div className="h-44 rounded-sm border border-slate-200 bg-[#F5F7FA] flex items-center justify-center text-xs text-[#64748B]">
                    No photo attached
                  </div>
                )}
              </div>

              <div>
                <div className="text-xs font-medium text-[#64748B] mb-1.5">Authority Resolution Photo</div>
                {report.resolutionPhotoUrl ? (
                  <img
                    src={report.resolutionPhotoUrl}
                    alt={`After-repair verification for ${report.id}`}
                    className="w-full h-44 object-cover rounded-sm border border-[#168C83]"
                  />
                ) : (
                  <div className="h-44 rounded-sm border border-slate-200 bg-[#F5F7FA] flex items-center justify-center text-xs text-[#64748B] text-center p-3">
                    After-repair photograph will appear here once resolved.
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Location Map */}
          <section className="bg-white border border-slate-200 rounded-sm p-5 flex flex-col gap-3">
            <h2 className="text-sm font-semibold text-[#10243A] flex items-center gap-1.5">
              <MapPin size={15} className="text-[#1769AA]" /> Location Information
            </h2>
            <MiniMapPicker lonlat={report.lonlat} interactive={false} className="w-full h-48 rounded-sm border border-slate-200 overflow-hidden" />
            <div className="text-xs text-[#64748B] flex flex-wrap justify-between gap-2 tabular-nums">
              <span>{report.locationName}</span>
              <span>{report.lonlat[1].toFixed(5)}° N, {report.lonlat[0].toFixed(5)}° E (±{report.gpsAccuracyM} m)</span>
            </div>
          </section>
        </div>
      </div>
    </CitizenPortalShell>
  );
}
