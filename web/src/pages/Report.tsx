import { TRUST_LABEL } from "../lib/format";
import { useMutation } from "@tanstack/react-query";
import { Camera, Crosshair, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { CitizenShell } from "../components/CitizenShell";
import { MiniMapPicker } from "../components/MiniMapPicker";
import { api, type SubmitResult } from "../lib/api";
import { CATEGORY_LABEL, TYPE_LABEL, int } from "../lib/format";

const CATS = ["drain_blockage", "pothole", "streetlight_out", "water_leak", "building_damage"] as const;
const DEFAULT: [number, number] = [74.86542, 12.86978]; // Pumpwell junction

function deviceToken() {
  let t = localStorage.getItem("infrapath.reporter");
  if (!t) {
    t = `dev-${crypto.getRandomValues(new Uint32Array(2)).join("")}`;
    localStorage.setItem("infrapath.reporter", t);
  }
  return t;
}

export function ReportPage() {
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [cat, setCat] = useState<string>("drain_blockage");
  const [pos, setPos] = useState<[number, number]>(DEFAULT);
  const [acc, setAcc] = useState<number | null>(null);
  const [locMsg, setLocMsg] = useState<string>("Pin placed at Pumpwell junction. Drag it, tap the map or use your location.");
  const [note, setNote] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const submit = useMutation({
    mutationFn: () => {
      const fd = new FormData();
      fd.set("lat", String(pos[1])); fd.set("lon", String(pos[0])); fd.set("category", cat);
      fd.set("gps_accuracy_m", String(acc ?? 8)); fd.set("note", note); fd.set("reporter", deviceToken());
      if (photo) fd.set("photo", photo);
      return api.submitReport(fd);
    },
  });

  const locate = () => {
    if (!navigator.geolocation) { setLocMsg("This browser cannot share location. Drag the pin instead."); return; }
    setLocMsg("Finding your location…");
    navigator.geolocation.getCurrentPosition(
      (p) => { setPos([p.coords.longitude, p.coords.latitude]); setAcc(Math.round(p.coords.accuracy)); setLocMsg(`Located to within ${Math.round(p.coords.accuracy)} m.`); },
      () => setLocMsg("Location permission was not given. Drag the pin to the spot instead."),
      { enableHighAccuracy: true, timeout: 8000 },
    );
  };

  if (submit.data) return <CitizenShell><Result r={submit.data} onAgain={() => { submit.reset(); setPhoto(null); setPreview(null); setNote(""); }} /></CitizenShell>;

  return (
    <CitizenShell>
      <h1 className="text-2xl font-semibold tracking-[-0.01em] mt-6">Report a problem</h1>
      <p className="text-ink-2 mt-1">We match your report to the exact drain, road or pole, and show you where it stands in the city’s repair queue.</p>
      <form className="mt-6 flex flex-col gap-6" onSubmit={(e) => { e.preventDefault(); submit.mutate(); }}>
        <div>
          <input ref={fileRef} id="photo" type="file" accept="image/*" capture="environment" className="sr-only"
            onChange={(e) => { const f = e.target.files?.[0] ?? null; setPhoto(f); setPreview(f ? URL.createObjectURL(f) : null); }} />
          {preview ? (
            <div className="relative">
              <img src={preview} alt="Your photo of the problem" className="w-full aspect-[4/3] object-cover rounded-md border border-rule" />
              <button type="button" onClick={() => fileRef.current?.click()}
                className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 bg-card border border-ink rounded-sm px-3 py-1.5 text-sm">
                <RotateCcw size={15} aria-hidden />Retake
              </button>
            </div>
          ) : (
            <label htmlFor="photo" className="flex flex-col items-center justify-center gap-2 w-full aspect-[4/3] rounded-md border-2 border-dashed border-rule-2 bg-card cursor-pointer hover:border-ink-2">
              <Camera size={32} strokeWidth={1.5} aria-hidden />
              <span className="font-medium">Take or choose a photo</span>
              <span className="text-sm text-muted">A clear photo makes your report count for more</span>
            </label>
          )}
        </div>

        <fieldset>
          <legend className="font-medium mb-2">What is the problem?</legend>
          <div className="flex flex-wrap gap-2">
            {CATS.map((c) => (
              <label key={c} className={`px-3.5 py-2 rounded-full border cursor-pointer select-none text-[15px] ${
                cat === c ? "bg-ink text-paper border-ink" : "bg-card border-rule-2 hover:border-ink-2"} has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent`}>
                <input type="radio" name="cat" value={c} checked={cat === c} onChange={() => setCat(c)} className="sr-only" />
                {CATEGORY_LABEL[c]}
              </label>
            ))}
          </div>
        </fieldset>

        <div>
          <div className="flex items-baseline justify-between mb-2">
            <span className="font-medium">Where is it?</span>
            <button type="button" onClick={locate} className="inline-flex items-center gap-1.5 text-sm text-accent font-medium">
              <Crosshair size={15} aria-hidden />Use my location
            </button>
          </div>
          <MiniMapPicker lonlat={pos} onMove={(lon, lat) => { setPos([lon, lat]); setAcc(8); setLocMsg("Pin moved."); }}
            className="w-full h-64 rounded-md border border-rule overflow-hidden" />
          <p className="text-sm text-muted mt-1.5" role="status">{locMsg} <span className="num">{pos[1].toFixed(5)}, {pos[0].toFixed(5)}</span></p>
        </div>

        <div>
          <label htmlFor="note" className="font-medium block mb-2">Anything else? <span className="text-muted font-normal">(optional)</span></label>
          <textarea id="note" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)}
            placeholder="For example: water overflows onto the footpath after rain"
            className="w-full px-3 py-2 border border-rule-2 rounded-sm bg-card text-[16px]" />
        </div>

        {submit.isError && <p role="alert" className="text-warn">{(submit.error as Error).message}</p>}
        <button disabled={submit.isPending} className="w-full py-3.5 rounded-md bg-ink text-paper text-[17px] font-medium disabled:opacity-50">
          {submit.isPending ? "Sending report…" : "Send report"}
        </button>
        <p className="text-sm text-muted -mt-3">Your name and phone are not collected. The tracker shows the case, never who reported it.</p>
      </form>
    </CitizenShell>
  );
}

function Result({ r, onAgain }: { r: SubmitResult; onAgain: () => void }) {
  const what = `${TYPE_LABEL[r.asset_type].toLowerCase()} ${r.asset_id}`;
  return (
    <div className="mt-6" role="status" aria-live="polite">
      <p className="text-sm text-ok font-medium">Report {r.report_id} received</p>
      <h1 className="text-2xl font-semibold tracking-[-0.01em] mt-1 leading-8">
        {r.joined ? "Joined" : "Opened"} case {r.case_id} on {what}
      </h1>
      <p className="text-ink-2 mt-1">{r.asset_name}</p>
      <dl className="grid grid-cols-3 border-y border-rule mt-5">
        <div className="py-3"><dt className="text-sm text-muted">Reports</dt><dd className="num text-2xl font-medium">{r.report_count}</dd></div>
        <div className="py-3 border-l border-rule pl-4"><dt className="text-sm text-muted">Queue rank</dt>
          <dd className="num text-2xl font-medium">{r.rank ?? "—"}<span className="text-sm text-muted font-normal">{r.rank ? ` of ${int(r.queue_size)}` : ""}</span></dd></div>
        <div className="py-3 border-l border-rule pl-4"><dt className="text-sm text-muted">Your report’s trust</dt><dd className="num text-2xl font-medium">{r.trust.trust.toFixed(2)}</dd></div>
      </dl>
      <h2 className="font-semibold mt-5">Here’s why</h2>
      <p className="mt-1">{r.reason}</p>
      {r.provisional && <p className="text-sm text-ink-2 mt-2">No mapped {TYPE_LABEL[r.asset_type].toLowerCase()} was within range, so a provisional asset was created for an engineer to verify.</p>}
      {!r.provisional && r.snap.distance_m != null && <p className="text-sm text-muted mt-2 num">Matched {r.snap.distance_m.toFixed(0)} m from your pin ({r.snap.rule}).</p>}
      <div className="mt-5 p-4 bg-card border border-rule rounded-md">
        <p className="text-sm font-medium mb-2">How much your report counts</p>
        <ul className="grid grid-cols-5 gap-2 text-xs">
          {Object.entries(r.trust.components).map(([k, v]) => (
            <li key={k}>
              <div className="h-1.5 bg-paper-2"><div className="h-full bg-accent" style={{ width: `${v * 100}%` }} /></div>
              <div className="mt-1">{TRUST_LABEL[k] ?? k}</div>
              <div className="num text-muted">{v.toFixed(2)}</div>
            </li>
          ))}
        </ul>
        {!r.trust.components.photo && <p className="text-xs text-muted mt-2">Adding a photo next time raises trust.</p>}
      </div>
      <div className="flex flex-col gap-3 mt-6">
        <Link to={`/track/${r.case_id}`} className="w-full text-center py-3 rounded-md bg-ink text-paper font-medium">Track case {r.case_id}</Link>
        <button onClick={onAgain} className="w-full py-3 rounded-md border border-ink font-medium">Report another problem</button>
      </div>
    </div>
  );
}
