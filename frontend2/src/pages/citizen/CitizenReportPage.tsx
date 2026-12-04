import { AlertCircle, Camera, Crosshair, MapPin, Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { MiniMapPicker } from "../../components/MiniMapPicker";
import { CitizenPortalShell } from "../../components/citizen/CitizenPortalShell";
import {
  type CitizenDamageType,
  type CitizenReportSeverity,
  useCitizenStore,
} from "../../lib/citizenStore";

const DAMAGE_TYPES: CitizenDamageType[] = [
  "Pothole",
  "Road Crack",
  "Damaged Road",
  "Waterlogging",
  "Other",
];

const SEVERITIES: CitizenReportSeverity[] = ["High", "Medium", "Low"];
const DEFAULT_LONLAT: [number, number] = [74.8481, 12.8732];

export function CitizenReportPage() {
  const nav = useNavigate();
  const submitReport = useCitizenStore((s) => s.submitReport);

  const [damageType, setDamageType] = useState<CitizenDamageType>("Pothole");
  const [severity, setSeverity] = useState<CitizenReportSeverity>("High");
  const [description, setDescription] = useState("");
  const [locationName, setLocationName] = useState("");
  const [lonlat, setLonlat] = useState<[number, number]>(DEFAULT_LONLAT);
  const [gpsAcc, setGpsAcc] = useState(10);
  const [gpsMessage, setGpsMessage] = useState("Use GPS capture or drag/click the map pin to set exact location.");

  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [photoName, setPhotoName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return () => {
      if (photoPreview && photoPreview.startsWith("blob:")) URL.revokeObjectURL(photoPreview);
    };
  }, [photoPreview]);

  const handlePhoto = (file: File | undefined) => {
    setError(null);
    if (!file) return;
    if (!/^image\/(jpeg|jpg|png|webp)$/i.test(file.type)) {
      setError("Please upload a valid JPEG, PNG, or WebP photograph.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError("Photograph exceeds the 10 MB size limit.");
      return;
    }
    if (photoPreview && photoPreview.startsWith("blob:")) URL.revokeObjectURL(photoPreview);
    setPhotoPreview(URL.createObjectURL(file));
    setPhotoName(file.name);
  };

  const captureGps = () => {
    if (!navigator.geolocation) {
      setGpsMessage("Geolocation is not supported by this browser. Please select the location manually on the map.");
      return;
    }
    setGpsMessage("Requesting GPS coordinates...");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLonlat([pos.coords.longitude, pos.coords.latitude]);
        setGpsAcc(Math.round(pos.coords.accuracy));
        setGpsMessage(`GPS location captured (±${Math.round(pos.coords.accuracy)} m).`);
      },
      () => {
        setGpsMessage("Location permission denied. Drag the map pin or enter the street name manually.");
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (description.trim().length < 10) {
      setError("Please provide a description of at least 10 characters.");
      return;
    }
    if (locationName.trim().length < 3) {
      setError("Please enter a street name, landmark, or ward.");
      return;
    }

    const created = submitReport({
      damageType,
      severity,
      description,
      locationName,
      lonlat,
      gpsAccuracyM: gpsAcc,
      photoUrl: photoPreview ?? undefined,
    });
    nav(`/citizen/reports/${created.id}`);
  };

  return (
    <CitizenPortalShell>
      <div className="max-w-4xl mx-auto">
        <div className="mb-5">
          <h1 className="text-2xl font-semibold text-[#10243A]">Report Infrastructure Damage</h1>
          <p className="text-sm text-[#64748B] mt-1">
            Submit geotagged damage details and photographic evidence for municipal inspection.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-sm p-6 flex flex-col gap-6" noValidate>
          {error && (
            <div role="alert" className="flex items-start gap-2 p-3 rounded-sm bg-red-50 border border-red-200 text-xs text-red-800">
              <AlertCircle size={15} className="shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Damage Type & Severity */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <span className="block text-xs font-semibold text-[#10243A] uppercase tracking-wider mb-2">
                1. Damage Type *
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {DAMAGE_TYPES.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setDamageType(t)}
                    className={`px-3 py-2 text-xs font-medium rounded-sm border text-left transition-colors ${
                      damageType === t
                        ? "bg-[#10243A] text-white border-[#10243A]"
                        : "bg-white text-[#1E293B] border-slate-300 hover:bg-[#F5F7FA]"
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="block text-xs font-semibold text-[#10243A] uppercase tracking-wider mb-2">
                2. Perceived Severity
              </span>
              <div className="grid grid-cols-3 gap-2">
                {SEVERITIES.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setSeverity(s)}
                    className={`px-3 py-2 text-xs font-medium rounded-sm border transition-colors ${
                      severity === s
                        ? "bg-[#1769AA] text-white border-[#1769AA]"
                        : "bg-white text-[#1E293B] border-slate-300 hover:bg-[#F5F7FA]"
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Description */}
          <div>
            <label htmlFor="rep-desc" className="block text-xs font-semibold text-[#10243A] uppercase tracking-wider mb-2">
              3. Issue Description *
            </label>
            <textarea
              id="rep-desc"
              rows={3}
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe the size, depth, safety hazard, or waterlogging impact..."
              className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-sm bg-white focus:outline-none focus:border-[#1769AA] focus:ring-1 focus:ring-[#1769AA]"
            />
          </div>

          {/* Location Capture + Manual Fallback */}
          <div className="pt-4 border-t border-slate-200">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <span className="text-xs font-semibold text-[#10243A] uppercase tracking-wider flex items-center gap-1.5">
                <MapPin size={14} className="text-[#1769AA]" /> 4. Location &amp; GPS Coordinates *
              </span>
              <button
                type="button"
                onClick={captureGps}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm border border-slate-300 bg-[#F5F7FA] text-xs font-medium text-[#10243A] hover:bg-slate-200/70"
              >
                <Crosshair size={13} className="text-[#1769AA]" /> Capture GPS Location
              </button>
            </div>

            <div className="mb-3">
              <label htmlFor="rep-loc" className="block text-xs font-medium text-[#64748B] mb-1">
                Street name, junction, or landmark (manual fallback)
              </label>
              <input
                id="rep-loc"
                type="text"
                required
                value={locationName}
                onChange={(e) => setLocationName(e.target.value)}
                placeholder="e.g. Jyoti Circle Bus Stop, Hampankatta"
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-sm bg-white focus:outline-none focus:border-[#1769AA]"
              />
            </div>

            <MiniMapPicker
              lonlat={lonlat}
              onMove={(lng, lat) => {
                setLonlat([lng, lat]);
                setGpsMessage(`Manual map pin set (${lat.toFixed(5)}° N, ${lng.toFixed(5)}° E).`);
              }}
              className="w-full h-56 rounded-sm border border-slate-300 overflow-hidden"
            />
            <p className="text-xs text-[#64748B] mt-2 tabular-nums">
              {gpsMessage} · Coordinates: {lonlat[1].toFixed(5)}° N, {lonlat[0].toFixed(5)}° E (±{gpsAcc} m)
            </p>
          </div>

          {/* Photograph Upload */}
          <div className="pt-4 border-t border-slate-200">
            <span className="block text-xs font-semibold text-[#10243A] uppercase tracking-wider mb-2 flex items-center gap-1.5">
              <Camera size={14} className="text-[#1769AA]" /> 5. Supporting Photograph (Optional)
            </span>
            <div className="flex flex-wrap items-center gap-3">
              <input
                ref={fileRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => handlePhoto(e.target.files?.[0])}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-sm border border-slate-300 bg-[#F5F7FA] text-xs font-medium text-[#10243A] hover:bg-slate-200/70"
              >
                <Upload size={14} /> Upload Photograph (JPEG/PNG/WebP)
              </button>
              {photoName && <span className="text-xs text-[#64748B]">{photoName}</span>}
            </div>
            {photoPreview && (
              <div className="mt-3">
                <img
                  src={photoPreview}
                  alt="Uploaded damage preview"
                  className="h-44 w-auto rounded-sm border border-slate-300 object-cover"
                />
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-[#64748B]">
              Submitted reports appear immediately in My Reports (local session).
            </span>
            <button
              type="submit"
              className="px-6 py-2.5 rounded-sm bg-[#10243A] text-white text-sm font-medium hover:bg-[#1769AA] transition-colors"
            >
              Submit Report
            </button>
          </div>
        </form>
      </div>
    </CitizenPortalShell>
  );
}
