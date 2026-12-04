import { Camera, CheckCircle2, Cpu, Link2, ScanSearch, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { MockAIBadge } from "../components/grievance/GrievanceBadges";
import { useGrievanceStore } from "../lib/grievanceStore";
import { mockVisionAdapter } from "../lib/infraAI";
import { useInfraStore } from "../lib/infraStore";
import type { InspectionResult } from "../lib/infraTypes";

const SAMPLE_ROAD_SVG =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="440" viewBox="0 0 720 440">
      <rect width="720" height="440" fill="#4A4842"/>
      <rect y="330" width="720" height="110" fill="#3B3934"/>
      <line x1="0" y1="220" x2="720" y2="220" stroke="#E9C98B" stroke-width="5" stroke-dasharray="28 18"/>
      <ellipse cx="290" cy="245" rx="96" ry="48" fill="#1A1A17" stroke="#2E2C27" stroke-width="6"/>
      <path d="M440 250 L530 285 L590 270 M475 265 L510 310" stroke="#1A1A17" stroke-width="4" fill="none"/>
      <text x="20" y="34" fill="#FAF8F4" font-family="monospace" font-size="14">SAMPLE ROAD SURFACE · JYOTI CIRCLE CORRIDOR</text>
    </svg>`,
  );

export function InspectionLabPage() {
  const { assets, attachInspectionToAsset, contributeCitizenReportToAsset } = useInfraStore();
  const { grievances } = useGrievanceStore();

  const [selectedAssetId, setSelectedAssetId] = useState(assets[0]?.id ?? "");
  const [photoUrl, setPhotoUrl] = useState<string>(SAMPLE_ROAD_SVG);
  const [fileName, setFileName] = useState("sample-pothole-jyoti.jpg");
  const [fileSize, setFileSize] = useState(210_000);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<InspectionResult | null>(null);
  const [attachedMsg, setAttachedMsg] = useState<string | null>(null);

  const [linkGrievanceId, setLinkGrievanceId] = useState(grievances[0]?.id ?? "");
  const [linkMsg, setLinkMsg] = useState<string | null>(null);

  const fileRef = useRef<HTMLInputElement>(null);
  const selectedAsset = assets.find((a) => a.id === selectedAssetId) ?? assets[0];

  const handleFile = (file: File | undefined) => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setPhotoUrl(url);
    setFileName(file.name);
    setFileSize(file.size);
    setResult(null);
    setAttachedMsg(null);
  };

  const runInspection = async () => {
    if (!selectedAsset) return;
    setRunning(true);
    setAttachedMsg(null);
    const res = await mockVisionAdapter.analyzePhoto({
      assetId: selectedAsset.id,
      fileName,
      fileSizeBytes: fileSize,
      photoUrl,
    });
    setResult(res);
    setRunning(false);
  };

  const handleAttach = () => {
    if (!result || !selectedAsset) return;
    const { updatedAsset, taskId } = attachInspectionToAsset(selectedAsset.id, result);
    setAttachedMsg(
      `Attached ${result.id} to ${updatedAsset.id} (condition updated to ${updatedAsset.conditionScore}/100; linked task ${taskId}).`,
    );
  };

  const handleContributeGrievance = () => {
    const g = grievances.find((item) => item.id === linkGrievanceId);
    if (!g || !selectedAsset) return;
    const avgEv = g.reports.length > 0 ? g.reports[0].evidence.confidence : 0.8;
    contributeCitizenReportToAsset(selectedAsset.id, g.id, g.affectedCitizens * 450, avgEv);
    setLinkMsg(
      `Linked ${g.id} (${g.affectedCitizens} citizen report${g.affectedCitizens === 1 ? "" : "s"}) to ${selectedAsset.id} without duplicating the asset.`,
    );
  };

  return (
    <div className="h-full overflow-y-auto bg-paper">
      <div className="max-w-[1320px] mx-auto px-4 md:px-6 py-5 flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-semibold tracking-[-0.01em]">AI Infrastructure Inspection</h1>
              <MockAIBadge label="Demo Vision Adapter (YOLO + OpenCV Ready)" />
            </div>
            <p className="text-sm text-ink-2 mt-0.5">
              Upload road/infrastructure imagery for pothole, crack, and surface damage detection, then contribute findings to asset records.
            </p>
          </div>
          <Link
            to="/decision"
            className="px-3.5 py-1.5 rounded-sm bg-ink text-paper text-sm font-medium hover:opacity-90"
          >
            Open Decision Center →
          </Link>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[1fr_420px] gap-5 items-start">
          {/* Left: Photo Canvas + Detection Bounding Boxes */}
          <section className="bg-card border border-rule rounded-md p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-rule">
              <span className="text-sm font-semibold flex items-center gap-1.5">
                <Camera size={15} /> Inspection Imagery &amp; Detection Overlay
              </span>
              <div className="flex items-center gap-2">
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => handleFile(e.target.files?.[0])}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-sm border border-rule-2 bg-paper-2 hover:bg-rule"
                >
                  <Upload size={13} /> Upload photo
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPhotoUrl(SAMPLE_ROAD_SVG);
                    setFileName("sample-pothole-jyoti.jpg");
                    setFileSize(210_000);
                    setResult(null);
                  }}
                  className="px-2.5 py-1.5 text-xs rounded-sm border border-rule-2 bg-card hover:bg-paper-2"
                >
                  Sample road photo
                </button>
              </div>
            </div>

            <div className="relative mt-3 bg-paper-2 border border-rule rounded-sm overflow-hidden">
              <img src={photoUrl} alt="Infrastructure inspection target" className="w-full max-h-[420px] object-contain mx-auto block" />
              {result &&
                result.detections.map((d) => (
                  <div
                    key={d.id}
                    style={{
                      left: `${d.bbox.x}%`,
                      top: `${d.bbox.y}%`,
                      width: `${d.bbox.w}%`,
                      height: `${d.bbox.h}%`,
                    }}
                    className="absolute border-2 border-[#8C1D18] bg-[#8C1D18]/15 pointer-events-none"
                  >
                    <span className="inline-block bg-[#8C1D18] text-paper text-2xs font-medium px-1.5 py-0.5 whitespace-nowrap">
                      {d.label} · {Math.round(d.confidence * 100)}%
                    </span>
                  </div>
                ))}
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-muted">
              <span className="num">File: {fileName} ({Math.round(fileSize / 1024)} KB)</span>
              <span>Adapter: {mockVisionAdapter.mode} — designed for YOLO-v8 + OpenCV</span>
            </div>
          </section>

          {/* Right: Controls + Detection Output + Asset Contribution */}
          <aside className="flex flex-col gap-4">
            <section className="bg-card border border-rule rounded-md p-4">
              <h2 className="text-sm font-semibold pb-2.5 border-b border-rule">1. Select Target Asset &amp; Run Detection</h2>
              <div className="mt-3 flex flex-col gap-3">
                <div>
                  <label htmlFor="insp-asset" className="block text-xs text-muted mb-1">Infrastructure asset</label>
                  <select
                    id="insp-asset"
                    value={selectedAssetId}
                    onChange={(e) => setSelectedAssetId(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs border border-rule-2 rounded-sm bg-paper"
                  >
                    {assets.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.id} — {a.name} ({a.type})
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="button"
                  onClick={runInspection}
                  disabled={running}
                  className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-sm bg-accent text-paper text-sm font-medium hover:bg-accent-2 disabled:opacity-50"
                >
                  <ScanSearch size={15} />
                  {running ? "Running simulated vision..." : "Run AI Damage Detection"}
                </button>
              </div>
            </section>

            {/* Detection Results */}
            <section className="bg-card border border-rule rounded-md p-4">
              <div className="flex items-center justify-between pb-2.5 border-b border-rule">
                <h2 className="text-sm font-semibold flex items-center gap-1.5">
                  <Cpu size={14} className="text-accent" /> 2. Detection Output
                </h2>
                <MockAIBadge label="Simulated Output" />
              </div>

              {!result ? (
                <p className="text-xs text-muted mt-3">
                  Run detection to inspect potholes, road cracks, and visible surface damage. Outputs are clearly marked as demonstration predictions until connected to a live YOLO/OpenCV service.
                </p>
              ) : (
                <div className="mt-3 flex flex-col gap-3">
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="bg-paper p-2 rounded-sm border border-rule">
                      <div className="text-2xs text-muted">Estimated Severity</div>
                      <div className="num text-base font-semibold text-warn">{result.overallSeverity} / 5</div>
                    </div>
                    <div className="bg-paper p-2 rounded-sm border border-rule">
                      <div className="text-2xs text-muted">Mean Confidence</div>
                      <div className="num text-base font-semibold">{Math.round(result.overallConfidence * 100)}%</div>
                    </div>
                  </div>

                  <ul className="divide-y divide-rule text-xs">
                    {result.detections.map((d) => (
                      <li key={d.id} className="py-1.5 flex items-center justify-between">
                        <span className="font-medium">{d.label}</span>
                        <span className="num text-muted">
                          Sev {d.severityScore}/5 · {Math.round(d.confidence * 100)}% conf
                        </span>
                      </li>
                    ))}
                  </ul>

                  <button
                    type="button"
                    onClick={handleAttach}
                    className="w-full py-2 rounded-sm bg-ink text-paper text-xs font-medium hover:opacity-90"
                  >
                    Attach Inspection to {selectedAsset?.id} &amp; Update Task
                  </button>

                  {attachedMsg && (
                    <p className="text-xs text-ok flex items-start gap-1.5 bg-[#E6F2EB] p-2 rounded-sm border border-ok/30">
                      <CheckCircle2 size={14} className="shrink-0 mt-0.5" />
                      <span>{attachedMsg}</span>
                    </p>
                  )}
                </div>
              )}
            </section>

            {/* Citizen Report -> Infrastructure Record Integration */}
            <section className="bg-card border border-rule rounded-md p-4">
              <h2 className="text-sm font-semibold flex items-center gap-1.5 pb-2.5 border-b border-rule">
                <Link2 size={14} className="text-accent" /> 3. Link Citizen Grievance Evidence
              </h2>
              <p className="text-2xs text-ink-2 mt-2">
                Contribute a citizen complaint&apos;s photo and affected-population count directly to {selectedAsset?.id} without creating duplicate infrastructure assets.
              </p>
              <div className="mt-2.5 flex flex-col gap-2">
                <select
                  value={linkGrievanceId}
                  onChange={(e) => setLinkGrievanceId(e.target.value)}
                  aria-label="Select citizen grievance to link"
                  className="w-full px-2.5 py-1.5 text-xs border border-rule-2 rounded-sm bg-paper"
                >
                  {grievances.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.id} — {g.title} ({g.affectedCitizens} reports)
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleContributeGrievance}
                  className="py-1.5 px-3 rounded-sm border border-accent text-accent text-xs font-medium hover:bg-accent-soft"
                >
                  Contribute Evidence to {selectedAsset?.id}
                </button>
                {linkMsg && <p className="text-2xs text-ok">{linkMsg}</p>}
              </div>
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
}
