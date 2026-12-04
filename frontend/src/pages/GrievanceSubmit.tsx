/**
 * Log a complaint taken by phone or at the counter. It goes through the same path as a citizen's report:
 * the server snaps it to the nearest matching asset, joins or opens a case, scores the photo and re-ranks.
 */
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Card, PageHeader } from "../components/Layout";
import { MiniMapPicker } from "../components/MiniMapPicker";
import { ActError, AREA, Btn, Field, INPUT, PhotoInput, Pill, useAct } from "../components/Ops";
import { ops } from "../lib/api";
import { CATEGORY_LABEL, int } from "../lib/format";

const DEPT_OF: Record<string, string> = {
  pothole: "Roads & Highways Department", drain_blockage: "Stormwater & Drainage Division", water_leak: "Municipal Water Supply Board",
  streetlight_out: "Civic Electrical & Lighting Cell", building_damage: "Civic Safety & Traffic Coordination",
};
const START: [number, number] = [74.8562, 12.8698];

export function GrievanceSubmitPage() {
  const nav = useNavigate();
  const [category, setCategory] = useState("pothole");
  const [where, setWhere] = useState<[number, number]>(START);
  const [note, setNote] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const send = useAct((fd: FormData) => ops.report(fd), [["ops-grievances"], ["ops-analytics"], ["queue"], ["summary"], ["map-scores"]]);
  const r = send.data;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const fd = new FormData();
    fd.append("lon", String(where[0]));
    fd.append("lat", String(where[1]));
    fd.append("category", category);
    fd.append("note", note);
    if (photo) fd.append("photo", photo);
    send.mutate(fd);
  };

  return (
    <div className="max-w-5xl mx-auto px-8 py-7 flex flex-col gap-6">
      <PageHeader title="Log a complaint" sub="For complaints taken by phone or at the counter. The server matches it to an asset and a case exactly as it does a citizen's report." />
      <div className="grid grid-cols-12 gap-5 items-start">
        <Card className="col-span-12 lg:col-span-7" title="Complaint">
          <form onSubmit={submit} className="p-4 flex flex-col gap-4">
            <Field label="Problem" htmlFor="gs-cat" hint={`Goes to ${DEPT_OF[category]}`}>
              <select id="gs-cat" className={INPUT} value={category} onChange={(e) => setCategory(e.target.value)}>
                {Object.entries(CATEGORY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </Field>
            <Field label="Location" hint={<span className="num">Drag the pin to the spot. {where[1].toFixed(5)}, {where[0].toFixed(5)}</span>}>
              <MiniMapPicker lonlat={where} onMove={(lon, lat) => setWhere([lon, lat])} className="h-64 rounded-md overflow-hidden border border-rule" />
            </Field>
            <Field label="What the caller said" htmlFor="gs-note">
              <textarea id="gs-note" rows={3} className={AREA} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Water standing on the road since morning" />
            </Field>
            <Field label="Photo (optional)"><PhotoInput id="gs-photo" file={photo} onFile={setPhoto} /></Field>
            <div><Btn type="submit" busy={send.isPending}>Log complaint</Btn></div>
            <ActError text={send.errorText} />
          </form>
        </Card>

        <Card className="col-span-12 lg:col-span-5" title="What the server did">
          {!r ? <p className="p-4 text-sm text-muted">Log the complaint to see which asset it was matched to, whether it joined an existing case, and where that case now ranks.</p> : (
            <div role="region" aria-label="Logged complaint" className="p-4 flex flex-col gap-3 text-sm">
              <p className="flex items-center gap-2"><Pill tone="ok">Logged</Pill><span className="font-medium num">{r.report_id}</span></p>
              <p>Matched to <span className="font-medium">{r.asset_name}</span>{r.snap.distance_m != null ? `, ${int(Math.round(r.snap.distance_m))} m from the pin` : ""} ({r.snap.rule}).</p>
              <p>{r.joined ? `Joined grievance ${r.case_id}, which now has ${int(r.report_count)} reports.` : `Opened a new grievance, ${r.case_id}.`}</p>
              <p className="num">{r.rank ? `The asset ranks ${int(r.rank)} of ${int(r.queue_size)}, Priority index ${r.index}.` : `The asset is not in the queue yet (index ${r.index}).`}</p>
              <div className="flex gap-2 pt-1">
                <Btn onClick={() => nav(`/grievances/${r.case_id}`)}>Open {r.case_id}</Btn>
                <Btn kind="line" onClick={() => { send.reset(); setNote(""); setPhoto(null); }}>Log another</Btn>
              </div>
            </div>
          )}
        </Card>
      </div>
      <Link to="/grievances" className="text-sm font-medium text-accent hover:underline w-fit">Back to grievances</Link>
    </div>
  );
}
