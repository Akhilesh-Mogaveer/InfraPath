/**
 * Report a problem, signed in. The report is tied to the account on the server, so it appears under My reports
 * and every change the city makes to it comes back as an update.
 */
import { Crosshair } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { CitizenPortalShell } from "../../components/citizen/CitizenPortalShell";
import { MiniMapPicker } from "../../components/MiniMapPicker";
import { ActError, AREA, Btn, Field, PhotoInput, Pill, useAct } from "../../components/Ops";
import { ops } from "../../lib/api";
import { CATEGORY_LABEL, int } from "../../lib/format";

const START: [number, number] = [74.8562, 12.8698];

export function CitizenReportPage() {
  const [category, setCategory] = useState("pothole");
  const [where, setWhere] = useState<[number, number]>(START);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [locating, setLocating] = useState(false);
  const [locErr, setLocErr] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const send = useAct((fd: FormData) => ops.report(fd), [["my-reports"]]);
  const r = send.data;

  const locate = () => {
    if (!navigator.geolocation) return setLocErr("This browser cannot share its location. Drag the pin instead.");
    setLocating(true);
    setLocErr(null);
    navigator.geolocation.getCurrentPosition(
      (p) => { setWhere([p.coords.longitude, p.coords.latitude]); setAccuracy(p.coords.accuracy); setLocating(false); },
      () => { setLocErr("Location was not shared. Drag the pin to the spot instead."); setLocating(false); },
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const fd = new FormData();
    fd.append("lon", String(where[0]));
    fd.append("lat", String(where[1]));
    fd.append("category", category);
    fd.append("note", note);
    if (accuracy != null) fd.append("gps_accuracy_m", String(Math.round(accuracy)));
    if (photo) fd.append("photo", photo);
    send.mutate(fd);
  };

  if (r) {
    return (
      <CitizenPortalShell>
        <section role="region" aria-label="Report sent" className="max-w-xl mx-auto border border-rule rounded-lg bg-card p-6 flex flex-col gap-3">
          <p className="flex items-center gap-2"><Pill tone="ok">Sent</Pill><span className="text-sm text-muted num">{r.report_id}</span></p>
          <h1 className="text-[22px] font-bold tracking-[-0.01em]">Thank you. Your report is {r.joined ? `part of grievance ${r.case_id}` : `grievance ${r.case_id}`}.</h1>
          <p className="text-sm text-ink-2">It was matched to {r.asset_name}{r.joined ? `, which ${int(r.report_count - 1)} other report${r.report_count === 2 ? "" : "s"} already flagged` : ""}.
            {r.rank ? ` That puts it ${int(r.rank)} of ${int(r.queue_size)} in the city's repair queue.` : " The city reviews it before it joins the repair queue."}</p>
          <p className="text-sm text-ink-2">It goes to {r.grievance.department}, which aims to name an officer within {r.grievance.sla_hours} hours.</p>
          <div className="flex flex-wrap gap-2 pt-2">
            <Link to={`/citizen/reports/${r.case_id}`} className="btn inline-flex items-center h-10 px-4 rounded-md bg-accent text-white hover:bg-accent-2 text-sm font-semibold">Follow this report</Link>
            <Btn kind="line" className="h-10" onClick={() => { send.reset(); setNote(""); setPhoto(null); }}>Report something else</Btn>
          </div>
        </section>
      </CitizenPortalShell>
    );
  }

  return (
    <CitizenPortalShell>
      <form onSubmit={submit} className="max-w-xl mx-auto flex flex-col gap-5">
        <div>
          <h1 className="text-[26px] leading-8 font-bold tracking-[-0.02em]">Report a problem</h1>
          <p className="text-sm text-muted mt-1">Three things: what it is, where it is, and a photo if you can.</p>
        </div>
        <fieldset>
          <legend className="text-[13px] font-medium text-ink-2 mb-2">What is the problem?</legend>
          <div role="radiogroup" className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {Object.entries(CATEGORY_LABEL).map(([k, v]) => (
              <button key={k} type="button" role="radio" aria-checked={category === k} onClick={() => setCategory(k)}
                className={`btn h-11 px-3 rounded-md border text-sm font-medium text-left ${category === k ? "border-accent bg-accent-soft text-accent-2" : "border-rule-2 bg-card hover:bg-paper"}`}>{v}</button>
            ))}
          </div>
        </fieldset>
        <Field label="Where is it?" hint={<span className="num">Drag the pin to the exact spot. {where[1].toFixed(5)}, {where[0].toFixed(5)}{accuracy != null ? `, located to about ${Math.round(accuracy)} m` : ""}</span>}>
          <MiniMapPicker key={where.join()} lonlat={where} onMove={(lon, lat) => { setWhere([lon, lat]); setAccuracy(null); }} className="h-64 rounded-md overflow-hidden border border-rule" />
        </Field>
        <div className="-mt-2">
          <Btn kind="line" onClick={locate} busy={locating}><Crosshair size={15} aria-hidden /> Use my location</Btn>
          {locErr && <p className="text-[13px] text-warn mt-1.5">{locErr}</p>}
        </div>
        <Field label="Anything else? (optional)" htmlFor="cr-note">
          <textarea id="cr-note" rows={3} className={AREA} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Deep pothole in the left lane, near the bus stop" />
        </Field>
        <Field label="Photo (optional, but it helps)"><PhotoInput id="cr-photo" file={photo} onFile={setPhoto} /></Field>
        <div><Btn type="submit" busy={send.isPending} className="h-10 px-5">Send report</Btn></div>
        <ActError text={send.errorText} />
      </form>
    </CitizenPortalShell>
  );
}
