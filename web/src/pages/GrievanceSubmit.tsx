import { Camera, CheckCircle2, Crosshair, Layers, MapPin, Sparkles, Upload } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { MiniMapPicker } from "../components/MiniMapPicker";
import { EvidenceBadge, MockAIBadge, PriorityBadge } from "../components/grievance/GrievanceBadges";
import {
  classifyComplaintMock,
  DEPARTMENTS,
  detectDuplicateCluster,
  GRIEVANCE_CATEGORIES,
  verifyEvidenceMock,
  type EvidenceFileInput,
} from "../lib/grievanceAI";
import { useGrievanceStore, type SubmitComplaintOutcome } from "../lib/grievanceStore";
import type { GrievanceCategory } from "../lib/grievanceTypes";

const DEFAULT_LONLAT: [number, number] = [74.8481, 12.8732]; // Jyoti Circle

const LOCATION_IMPORTANCE_OPTIONS = [
  { label: "Residential street", score: 2 },
  { label: "Commercial market / transit stop", score: 3 },
  { label: "School / park pedestrian zone", score: 4 },
  { label: "Major arterial junction / hospital access", score: 5 },
];

export function GrievanceSubmitPage() {
  const { grievances, submitComplaint } = useGrievanceStore();

  const [citizenName, setCitizenName] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [manualCategory, setManualCategory] = useState<GrievanceCategory | null>(null);
  const [locationName, setLocationName] = useState("Jyoti Circle, Mangaluru");
  const [zone, setZone] = useState("Hampankatta");
  const [lonlat, setLonlat] = useState<[number, number]>(DEFAULT_LONLAT);
  const [gpsAcc, setGpsAcc] = useState(8);
  const [gpsStatus, setGpsStatus] = useState("Pin placed on map. Drag pin, click map, or use device GPS.");
  const [importanceIdx, setImportanceIdx] = useState(3);
  const [severity, setSeverity] = useState(4);

  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [fileInput, setFileInput] = useState<EvidenceFileInput | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const [outcome, setOutcome] = useState<SubmitComplaintOutcome | null>(null);

  useEffect(() => {
    return () => {
      if (photoPreview && photoPreview.startsWith("blob:")) URL.revokeObjectURL(photoPreview);
    };
  }, [photoPreview]);

  // Live AI classification
  const aiPrediction = useMemo(() => classifyComplaintMock(title, description), [title, description]);
  const activeCategory: GrievanceCategory = manualCategory ?? aiPrediction.predictedCategory;
  const activeDept = DEPARTMENTS[activeCategory];

  // Live Evidence Verification
  const existingHashes = useMemo(
    () => grievances.flatMap((g) => g.reports.map((r) => r.photoHash).filter(Boolean) as string[]),
    [grievances],
  );
  const evidenceCheck = useMemo(
    () => verifyEvidenceMock(fileInput, activeCategory, existingHashes),
    [fileInput, activeCategory, existingHashes],
  );

  // Live Duplicate Cluster Detection
  const duplicatePreview = useMemo(() => {
    if (!title.trim() && !description.trim()) return null;
    return detectDuplicateCluster(
      { title, description, category: activeCategory, lonlat },
      grievances,
    );
  }, [title, description, activeCategory, lonlat, grievances]);

  const handleFileChange = (file: File | undefined) => {
    if (!file) return;
    if (photoPreview && photoPreview.startsWith("blob:")) URL.revokeObjectURL(photoPreview);
    const url = URL.createObjectURL(file);
    setPhotoPreview(url);

    const img = new Image();
    img.onload = () => {
      setFileInput({
        name: file.name,
        type: file.type,
        sizeBytes: file.size,
        width: img.naturalWidth,
        height: img.naturalHeight,
        hash: `${file.name.toLowerCase()}::${file.size}`,
      });
    };
    img.onerror = () => {
      setFileInput({
        name: file.name,
        type: file.type,
        sizeBytes: file.size,
        hash: `${file.name.toLowerCase()}::${file.size}`,
      });
    };
    img.src = url;
  };

  const useSamplePhoto = async () => {
    try {
      const blob = await fetch("/sample/blocked-drain.jpg").then((r) => r.blob());
      const f = new File([blob], "sample-drain-road-evidence.jpg", { type: "image/jpeg" });
      handleFileChange(f);
    } catch {
      setFileInput({
        name: "sample-road-pothole.jpg",
        type: "image/jpeg",
        sizeBytes: 185_000,
        width: 1280,
        height: 960,
        hash: "sample-road-pothole::185000",
      });
    }
  };

  const useGps = () => {
    if (!navigator.geolocation) {
      setGpsStatus("Geolocation unsupported in this browser. Drag the map pin instead.");
      return;
    }
    setGpsStatus("Acquiring GPS coordinates...");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLonlat([pos.coords.longitude, pos.coords.latitude]);
        setGpsAcc(Math.round(pos.coords.accuracy));
        setGpsStatus(`GPS locked (±${Math.round(pos.coords.accuracy)} m).`);
      },
      () => setGpsStatus("Location permission denied. Use the map pin to set coordinates."),
      { enableHighAccuracy: true, timeout: 7000 },
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !description.trim()) return;
    const imp = LOCATION_IMPORTANCE_OPTIONS[importanceIdx];
    const res = submitComplaint({
      citizenName,
      title: title.trim(),
      description: description.trim(),
      category: activeCategory,
      manualOverride: manualCategory !== null && manualCategory !== aiPrediction.predictedCategory,
      locationName: locationName.trim() || "Mangaluru City",
      zone: zone.trim() || "Central",
      lonlat,
      gpsAccuracyM: gpsAcc,
      locationImportanceLabel: imp.label,
      locationImportanceScore: imp.score,
      severityRating: severity,
      photoUrl: photoPreview ?? undefined,
      fileInput,
    });
    setOutcome(res);
    window.scrollTo(0, 0);
  };

  if (outcome) {
    const g = outcome.grievance;
    return (
      <div className="h-full overflow-y-auto bg-paper">
        <div className="max-w-3xl mx-auto px-4 py-8">
          <div className="bg-card border border-rule rounded-md p-6">
            <div className="flex items-center gap-2 text-ok text-sm font-medium">
              <CheckCircle2 size={18} />
              <span>
                {outcome.clusteredIntoExisting
                  ? `Corroborating report ${outcome.reportId} clustered into existing complaint ${g.id}`
                  : `New complaint ${g.id} registered (${outcome.reportId})`}
              </span>
            </div>

            <h1 className="text-xl font-semibold mt-2">{g.title}</h1>
            <p className="text-sm text-ink-2 mt-1">
              {g.locationName} ({g.zone}) · Assigned to <span className="font-medium text-ink">{g.department}</span>
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-5 pt-4 border-t border-rule">
              <div>
                <div className="text-xs text-muted">Priority Assessment</div>
                <div className="mt-1"><PriorityBadge score={g.priority.score} tier={g.priority.tier} /></div>
              </div>
              <div>
                <div className="text-xs text-muted">Affected Citizens</div>
                <div className="num text-lg font-semibold mt-0.5">{g.affectedCitizens}</div>
              </div>
              <div>
                <div className="text-xs text-muted">Evidence Verification</div>
                <div className="mt-1"><EvidenceBadge status={evidenceCheck.status} /></div>
              </div>
            </div>

            <p className="text-xs text-ink-2 mt-4 bg-paper-2 p-3 rounded-sm border border-rule">
              {g.priority.explanation}
            </p>

            <div className="flex flex-wrap gap-3 mt-6">
              <Link
                to={`/grievances/${g.id}`}
                className="px-4 py-2 rounded-sm bg-accent text-paper text-sm font-medium hover:bg-accent-2"
              >
                Track &amp; manage {g.id}
              </Link>
              <Link
                to="/grievances"
                className="px-4 py-2 rounded-sm border border-rule-2 bg-card text-sm font-medium hover:bg-paper-2"
              >
                Back to grievance dashboard
              </Link>
              <button
                type="button"
                onClick={() => {
                  setOutcome(null);
                  setTitle("");
                  setDescription("");
                  setManualCategory(null);
                  setPhotoPreview(null);
                  setFileInput(null);
                }}
                className="px-4 py-2 rounded-sm border border-rule-2 text-sm hover:bg-paper-2"
              >
                Submit another
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto bg-paper">
      <div className="max-w-5xl mx-auto px-4 md:px-6 py-6">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <div>
            <h1 className="text-xl font-semibold tracking-[-0.01em]">Submit Civic Grievance</h1>
            <p className="text-sm text-ink-2 mt-0.5">
              AI-assisted triage, evidence verification, and automatic duplicate clustering.
            </p>
          </div>
          <Link to="/grievances" className="text-sm text-accent font-medium hover:underline">
            ← Back to dashboard
          </Link>
        </div>

        <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-[1fr_360px] gap-6 items-start">
          {/* Left Column: Form Inputs */}
          <div className="bg-card border border-rule rounded-md p-5 flex flex-col gap-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="cit-name" className="block text-xs font-medium text-ink-2 mb-1">
                  Citizen name (optional)
                </label>
                <input
                  id="cit-name"
                  type="text"
                  value={citizenName}
                  onChange={(e) => setCitizenName(e.target.value)}
                  placeholder="e.g. Rohan Prabhu"
                  className="w-full px-3 py-2 text-sm border border-rule-2 rounded-sm bg-paper"
                />
              </div>
              <div>
                <label htmlFor="cit-sev" className="block text-xs font-medium text-ink-2 mb-1">
                  Perceived severity ({severity}/5)
                </label>
                <input
                  id="cit-sev"
                  type="range"
                  min={1}
                  max={5}
                  value={severity}
                  onChange={(e) => setSeverity(Number(e.target.value))}
                  className="w-full mt-2"
                />
              </div>
            </div>

            <div>
              <label htmlFor="cit-title" className="block text-xs font-medium text-ink-2 mb-1">
                Complaint title *
              </label>
              <input
                id="cit-title"
                required
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Deep pothole near Jyoti Circle bus stop"
                className="w-full px-3 py-2 text-sm border border-rule-2 rounded-sm bg-paper"
              />
            </div>

            <div>
              <label htmlFor="cit-desc" className="block text-xs font-medium text-ink-2 mb-1">
                Detailed description *
              </label>
              <textarea
                id="cit-desc"
                required
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe the issue, hazards, and nearby landmarks..."
                className="w-full px-3 py-2 text-sm border border-rule-2 rounded-sm bg-paper"
              />
            </div>

            {/* Category Selection + Manual Override */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-xs font-medium text-ink-2">Infrastructure Category</span>
                {manualCategory && manualCategory !== aiPrediction.predictedCategory && (
                  <button
                    type="button"
                    onClick={() => setManualCategory(null)}
                    className="text-2xs text-accent underline"
                  >
                    Revert to AI suggestion ({aiPrediction.predictedCategory})
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {GRIEVANCE_CATEGORIES.map((cat) => {
                  const selected = activeCategory === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setManualCategory(cat)}
                      className={`px-3 py-2 text-xs font-medium rounded-sm border text-left transition-colors ${
                        selected
                          ? "bg-accent text-paper border-accent"
                          : "bg-paper text-ink-2 border-rule-2 hover:bg-paper-2"
                      }`}
                    >
                      {cat}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Location & Map */}
            <div className="pt-2 border-t border-rule">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <span className="text-xs font-medium text-ink-2 flex items-center gap-1">
                  <MapPin size={13} /> Location &amp; GPS Coordinates
                </span>
                <button
                  type="button"
                  onClick={useGps}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-sm border border-rule-2 bg-paper-2 hover:bg-rule"
                >
                  <Crosshair size={12} /> Use my GPS
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-2.5">
                <input
                  type="text"
                  value={locationName}
                  onChange={(e) => setLocationName(e.target.value)}
                  placeholder="Street / landmark"
                  aria-label="Street or landmark"
                  className="px-2.5 py-1.5 text-xs border border-rule-2 rounded-sm bg-paper"
                />
                <input
                  type="text"
                  value={zone}
                  onChange={(e) => setZone(e.target.value)}
                  placeholder="Ward / Zone"
                  aria-label="Ward or Zone"
                  className="px-2.5 py-1.5 text-xs border border-rule-2 rounded-sm bg-paper"
                />
                <select
                  value={importanceIdx}
                  onChange={(e) => setImportanceIdx(Number(e.target.value))}
                  aria-label="Location importance"
                  className="px-2.5 py-1.5 text-xs border border-rule-2 rounded-sm bg-paper"
                >
                  {LOCATION_IMPORTANCE_OPTIONS.map((o, i) => (
                    <option key={o.label} value={i}>{o.label}</option>
                  ))}
                </select>
              </div>
              <MiniMapPicker
                lonlat={lonlat}
                onMove={(lng, lat) => {
                  setLonlat([lng, lat]);
                  setGpsStatus(`Pin updated (${lat.toFixed(5)}° N, ${lng.toFixed(5)}° E).`);
                }}
                className="w-full h-48 rounded-sm border border-rule overflow-hidden"
              />
              <p className="text-2xs text-muted mt-1.5 num">
                {gpsStatus} · {lonlat[1].toFixed(5)}° N, {lonlat[0].toFixed(5)}° E (±{gpsAcc} m)
              </p>
            </div>

            {/* Evidence Upload */}
            <div className="pt-2 border-t border-rule">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-medium text-ink-2 flex items-center gap-1">
                  <Camera size={13} /> Supporting Photograph
                </span>
                <button type="button" onClick={useSamplePhoto} className="text-2xs text-accent underline">
                  Load sample evidence photo
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => handleFileChange(e.target.files?.[0])}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-sm border border-rule-2 bg-paper-2 hover:bg-rule"
                >
                  <Upload size={13} /> Upload photo (JPEG/PNG/WebP)
                </button>
                {fileInput && (
                  <span className="text-xs text-muted num">
                    {fileInput.name} ({Math.round(fileInput.sizeBytes / 1024)} KB)
                  </span>
                )}
              </div>
              {photoPreview && (
                <img
                  src={photoPreview}
                  alt="Uploaded evidence preview"
                  className="mt-3 h-36 w-auto rounded-sm border border-rule object-cover"
                />
              )}
            </div>

            <button
              type="submit"
              disabled={!title.trim() || !description.trim()}
              className="mt-2 py-2.5 px-4 rounded-sm bg-ink text-paper text-sm font-medium disabled:opacity-40 hover:opacity-90"
            >
              Submit Complaint to AI Triage
            </button>
          </div>

          {/* Right Column: Live AI Intelligence Sidebar */}
          <aside className="flex flex-col gap-4">
            {/* AI Classification Card */}
            <section className="bg-card border border-rule rounded-md p-4">
              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-rule">
                <span className="text-xs font-semibold flex items-center gap-1.5">
                  <Sparkles size={14} className="text-accent" /> AI Classification
                </span>
                <MockAIBadge />
              </div>
              <div className="mt-3 flex flex-col gap-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-muted">Predicted category</span>
                  <span className="font-semibold text-ink">{aiPrediction.predictedCategory}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted">Selected category</span>
                  <span className="font-semibold text-accent">
                    {activeCategory}
                    {manualCategory && manualCategory !== aiPrediction.predictedCategory ? " (Manual)" : ""}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted">Confidence</span>
                  <span className="num font-semibold">{Math.round(aiPrediction.confidence * 100)}%</span>
                </div>
                <div className="pt-2 border-t border-rule">
                  <div className="text-muted">Responsible department</div>
                  <div className="font-medium text-ink mt-0.5">{activeDept.name}</div>
                </div>
                <p className="text-2xs text-ink-2 bg-paper-2 p-2 rounded-sm border border-rule">
                  {aiPrediction.reasoning}
                </p>
              </div>
            </section>

            {/* Evidence Verification Engine Card */}
            <section className="bg-card border border-rule rounded-md p-4">
              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-rule">
                <span className="text-xs font-semibold">Evidence Verification Engine</span>
                <EvidenceBadge status={evidenceCheck.status} />
              </div>
              <div className="mt-3 text-xs flex flex-col gap-1.5">
                <div className="flex justify-between">
                  <span className="text-muted">Verification confidence</span>
                  <span className="num font-medium">{Math.round(evidenceCheck.confidence * 100)}%</span>
                </div>
                <ul className="list-disc pl-4 text-2xs text-ink-2 flex flex-col gap-1 mt-1">
                  {evidenceCheck.reasons.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              </div>
            </section>

            {/* Duplicate Detection Preview */}
            {duplicatePreview && (
              <section className="bg-[#FFF8EB] border border-[#DE9A4A] rounded-md p-4">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#7A4A0B]">
                  <Layers size={14} />
                  <span>Potential Duplicate Cluster Detected</span>
                </div>
                <p className="text-xs text-ink-2 mt-1.5 leading-5">
                  Matches <span className="font-semibold num">{duplicatePreview.matchedGrievance.id}</span> ({duplicatePreview.matchedGrievance.title}).
                  {" "}{duplicatePreview.reason}
                </p>
                <p className="text-2xs text-muted mt-1.5">
                  Submitting will attach your report as corroborating evidence and raise the cluster&apos;s priority.
                </p>
              </section>
            )}
          </aside>
        </form>
      </div>
    </div>
  );
}
