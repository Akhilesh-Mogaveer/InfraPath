import { TRUST_LABEL } from "../lib/format";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Camera, Crosshair, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { CitizenShell } from "../components/CitizenShell";
import { ContribBar, ContribLegend } from "../components/ContribBar";
import { MiniMapPicker } from "../components/MiniMapPicker";
import { RiskBadge } from "../components/RiskBadge";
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
  const meta = useQuery({ queryKey: ["meta"], queryFn: api.meta, staleTime: Infinity });
  const demo = !!meta.data?.demo_mode;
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

  const useSample = async () => {
    const b = await fetch("/sample/blocked-drain.jpg").then((r) => r.blob());
    const f = new File([b], "sample-blocked-drain.jpg", { type: "image/jpeg" });
    setPhoto(f); setPreview(URL.createObjectURL(f));
  };

  if (submit.data) return <CitizenShell><Result r={submit.data} onAgain={() => { submit.reset(); setPhoto(null); setPreview(null); setNote(""); }} /></CitizenShell>;

  return (
    <CitizenShell wide>
      <h1 className="text-2xl font-semibold tracking-[-0.01em] mt-6">Report a problem</h1>
      <p className="text-ink-2 mt-1">We match your report to the exact drain, road or pole, and show you where it stands in the city’s repair queue.</p>
      <ol className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink-2" aria-label="How reporting works">
        {["Add a photo", "Say what and where", "See its place in the queue"].map((t, i) => (
          <li key={t} className="flex items-center gap-1.5">
            <span className="num inline-grid place-items-center w-5 h-5 rounded-full border border-ink text-xs font-medium text-ink">{i + 1}</span>{t}
          </li>
        ))}
      </ol>
      <form className="mt-6 grid gap-6 lg:grid-cols-2 lg:gap-x-10" onSubmit={(e) => { e.preventDefault(); submit.mutate(); }}>
        <div className="flex flex-col gap-6">
          <div>
            <input ref={fileRef} id="photo" type="file" accept="image/*" capture="environment" className="sr-only"
              onChange={(e) => { const f = e.target.files?.[0] ?? null; setPhoto(f); setPreview(f ? URL.createObjectURL(f) : null); }} />
            {preview ? (
              <div className="relative">
                <img src={preview} alt="Your photo of the problem" className="w-full h-[220px] lg:h-[260px] object-cover rounded-md border border-rule" />
                <button type="button" onClick={() => fileRef.current?.click()}
                  className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 bg-card border border-ink rounded-sm px-3 py-1.5 text-sm">
                  <RotateCcw size={15} aria-hidden />Retake
                </button>
              </div>
            ) : (
              <label htmlFor="photo" className="flex flex-col items-center justify-center gap-2 w-full h-[220px] lg:h-[260px] rounded-md border-2 border-dashed border-rule-2 bg-card cursor-pointer hover:border-ink-2">
                <Camera size={30} strokeWidth={1.5} aria-hidden />
                <span className="font-medium">Take or choose a photo</span>
                <span className="text-sm text-muted">A clear photo makes your report count for more</span>
              </label>
            )}
            {demo && !preview && (
              <button type="button" onClick={useSample} className="mt-2 text-sm text-accent underline underline-offset-2">
                Use sample photo
              </button>
            )}
          </div>

          <fieldset>
            <legend className="font-medium mb-2">What is the problem?</legend>
            <div className="flex flex-wrap gap-2">
              {CATS.map((c) => (
                <label key={c} className={`px-3 py-2 rounded-[5px] border cursor-pointer select-none text-[15px] ${
                  cat === c ? "bg-accent text-white border-accent" : "bg-card border-rule-2 hover:border-ink-2"} has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent`}>
                  <input type="radio" name="cat" value={c} checked={cat === c} onChange={() => setCat(c)} className="sr-only" />
                  {CATEGORY_LABEL[c]}
                </label>
              ))}
            </div>
          </fieldset>
        </div>

        <div className="lg:row-span-2 flex flex-col">
          <div className="flex items-baseline justify-between mb-2">
            <span className="font-medium">Where is it?</span>
            <button type="button" onClick={locate} className="inline-flex items-center gap-1.5 text-sm text-accent font-medium">
              <Crosshair size={15} aria-hidden />Use my location
            </button>
          </div>
          <MiniMapPicker lonlat={pos} onMove={(lon, lat) => { setPos([lon, lat]); setAcc(8); setLocMsg("Pin moved."); }}
            className="w-full h-64 lg:h-auto lg:flex-1 lg:min-h-[420px] rounded-md border border-rule overflow-hidden" />
          <p className="text-sm text-muted mt-1.5" role="status">{locMsg} <span className="num">{pos[1].toFixed(5)}, {pos[0].toFixed(5)}</span></p>
        </div>

        <div className="flex flex-col gap-4">
          <div>
            <label htmlFor="note" className="font-medium block mb-2">Anything else? <span className="text-muted font-normal">(optional)</span></label>
            <textarea id="note" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)}
              placeholder="For example: water overflows onto the footpath after rain"
              className="w-full px-3 py-2 border border-rule-2 rounded-sm bg-card text-[16px]" />
          </div>
          {submit.isError && <p role="alert" className="text-warn">{(submit.error as Error).message}</p>}
          <button disabled={submit.isPending} className="w-full py-3.5 rounded-md bg-accent text-white hover:bg-accent-2 text-[17px] font-medium disabled:opacity-50">
            {submit.isPending ? "Sending report…" : "Send report"}
          </button>
          <p className="text-sm text-muted -mt-1">Your name and phone are not collected. The tracker shows the case, never who reported it.</p>
        </div>
      </form>
    </CitizenShell>
  );
}

function Result({ r, onAgain }: { r: SubmitResult; onAgain: () => void }) {
  useEffect(() => { window.scrollTo(0, 0); }, []);
  const what = `${TYPE_LABEL[r.asset_type].toLowerCase()} ${r.asset_id}`;
  return (
    <div className="mt-6" role="status" aria-live="polite">
      <p className="text-sm text-ok font-medium num">Report {r.report_id} received</p>
      <h1 className="text-2xl font-semibold tracking-[-0.01em] mt-1 leading-8">
        {r.joined ? "Joined" : "Opened"} case {r.case_id} on {what}
      </h1>
      <p className="text-ink-2 mt-1">{r.asset_name}</p>

      <section className="mt-5 bg-card border border-rule rounded-md" aria-label="Where your report stands">
        <dl className="grid grid-cols-3">
          <div className="px-4 py-3">
            <dt className="text-xs text-muted">Queue rank</dt>
            <dd className="num text-2xl font-medium tracking-[-0.01em]">{r.rank ?? "—"}<span className="text-sm text-muted font-normal">{r.rank ? ` of ${int(r.queue_size)}` : ""}</span></dd>
          </div>
          <div className="px-4 py-3 border-l border-rule">
            <dt className="text-xs text-muted">Reports on case</dt>
            <dd className="num text-2xl font-medium tracking-[-0.01em]">{r.report_count}</dd>
          </div>
          <div className="px-4 py-3 border-l border-rule">
            <dt className="text-xs text-muted">Priority</dt>
            <dd className="mt-1.5"><RiskBadge index={r.index} rc={r.risk_class} /></dd>
          </div>
        </dl>
        <div className="px-4 py-3 border-t border-rule">
          <h2 className="text-sm font-semibold">Why it is ranked here</h2>
          <p className="mt-1">{r.reason}</p>
          <ContribBar c={r.contributions} className="mt-3" />
          <ContribLegend c={r.contributions} className="mt-2" />
          {r.provisional && <p className="text-sm text-ink-2 mt-3">No mapped {TYPE_LABEL[r.asset_type].toLowerCase()} was within range, so a provisional asset was created for an engineer to verify.</p>}
          {!r.provisional && r.snap.distance_m != null && <p className="text-xs text-muted mt-3 num">Matched {r.snap.distance_m.toFixed(0)} m from your pin ({r.snap.rule}).</p>}
        </div>
        <div className="px-4 py-3 border-t border-rule">
          <div className="flex items-baseline justify-between">
            <h2 className="text-sm font-semibold">How much your report counts</h2>
            <span className="num text-sm"><span className="font-semibold">{r.trust.trust.toFixed(2)}</span><span className="text-muted"> of 1</span></span>
          </div>
          <ul className="grid grid-cols-5 gap-2 text-xs mt-2">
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
      </section>

      <div className="flex flex-col gap-3 mt-6">
        <Link to={`/track/${r.case_id}`} className="w-full text-center py-3 rounded-md bg-accent text-white hover:bg-accent-2 font-medium">Track case {r.case_id}</Link>
        <button onClick={onAgain} className="w-full py-3 rounded-md border border-ink font-medium">Report another problem</button>
      </div>
    </div>
  );
}
