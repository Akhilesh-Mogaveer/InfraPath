/**
 * Emergency response. Two sources, both on the server: assets the rain forecast escalated that are already
 * High risk or worse, and incidents staff register here. Each gets a response score, a respond-by time from
 * its severity, a recommended team (nearest free team with the right skills) and a lifecycle that moves one
 * step at a time. The commissioner verifies closure.
 */
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { AlertTriangle, CloudRain } from "lucide-react";
import { useMemo, useState } from "react";
import { CityMap, type PackagePin } from "../components/CityMap";
import { Card, PageHeader, SummaryStrip } from "../components/Layout";
import { MiniMapPicker } from "../components/MiniMapPicker";
import { ActError, AREA, Btn, Due, Field, INPUT, Pill, TD, TH, Timeline, useAct, useCanAct } from "../components/Ops";
import { ErrorNote, Skel } from "../components/States";
import { ops, type Emergency, type EmergencyBoard, type IncidentBody } from "../lib/api";
import { ago, int } from "../lib/format";

const RC = { Critical: 4, High: 3, Moderate: 2 } as const;
const REFRESH = [["ops-emergencies"]];
const CLOSED = (e: Emergency) => e.status === "Resolved" || e.status === "Verified Closure";

export function EmergencyResponsePage() {
  const q = useQuery({ queryKey: ["ops-emergencies"], queryFn: ops.emergencies, refetchInterval: 30_000 });
  const [sel, setSel] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const can = useCanAct();
  const d = q.data;
  const items = d?.items ?? [];
  const cur = items.find((e) => e.id === sel) ?? items[0];
  const active = items.filter((e) => !CLOSED(e));
  const pins = useMemo<PackagePin[]>(() => active.map((e, i) => ({ id: e.id, n: i + 1, lonlat: e.lonlat, rc: RC[e.severity] })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [active.map((e) => e.id + e.severity).join()]);

  return (
    <div className="max-w-7xl mx-auto px-8 py-7 flex flex-col gap-6">
      <PageHeader title="Emergency response"
        sub="Assets the forecast pushed into danger, and incidents staff report. Each is scored, given a respond-by time and matched to the nearest free team with the right skills.">
        {can && <Btn onClick={() => setAdding((v) => !v)} kind={adding ? "line" : "primary"}>{adding ? "Close the form" : "Register an emergency"}</Btn>}
      </PageHeader>

      {q.error ? <ErrorNote error={q.error} onRetry={() => q.refetch()} /> : (
        <SummaryStrip label="Emergency status" items={[
          { label: "Active", value: d ? int(active.length) : "…" },
          { label: "Critical", value: d ? int(active.filter((e) => e.severity === "Critical").length) : "…" },
          { label: "No team yet", value: d ? int(active.filter((e) => !e.team).length) : "…" },
          { label: "Past respond-by", value: d ? <span className={active.some((e) => e.escalation) ? "text-warn" : ""}>{int(active.filter((e) => e.escalation).length)}</span> : "…" },
          { label: "Teams free", value: d ? `${int(d.teams.filter((t) => !t.busy_with).length)} of ${int(d.teams.length)}` : "…" },
        ]} />
      )}

      {d && <RainLine d={d} />}
      {d && d.notifications.length > 0 && (
        <ul aria-label="Alerts" className="flex flex-col gap-1.5">
          {d.notifications.slice(0, 4).map((n) => (
            <li key={n.id} className={`flex items-center gap-2 text-sm px-3 py-2 rounded-md ${n.level === "warn" ? "bg-[#F7E4E1] text-warn" : "bg-paper-2 text-ink-2"}`}>
              <AlertTriangle size={14} aria-hidden className="shrink-0" /> {n.text}
            </li>
          ))}
        </ul>
      )}

      <AnimatePresence>{adding && d && <Register key="reg" types={d.types} onDone={(id) => { setAdding(false); setSel(id); }} />}</AnimatePresence>

      <div className="grid grid-cols-12 gap-5 items-start">
        <Card className="col-span-12 lg:col-span-5" title="Incidents" aside={d ? `${int(items.length)}` : undefined}>
          {q.isLoading && <div className="p-4 flex flex-col gap-3">{Array.from({ length: 5 }).map((_, i) => <Skel key={i} h={40} />)}</div>}
          {d && !items.length && <p className="p-4 text-sm text-muted">No emergencies. Forecast escalations appear here when heavy rain is due; staff can register an incident at any time.</p>}
          <ul role="listbox" aria-label="Incidents" className="divide-y divide-rule max-h-[640px] overflow-y-auto">
            {items.map((e, i) => {
              const on = e.id === cur?.id;
              return (
                <li key={e.id} role="option" aria-selected={on}>
                  <button type="button" onClick={() => setSel(e.id)}
                    className={`w-full text-left px-4 py-3 flex gap-3 ${on ? "bg-accent-soft" : "hover:bg-paper"} ${CLOSED(e) ? "opacity-60" : ""}`}>
                    <span className="num text-xs text-muted w-5 pt-0.5">{CLOSED(e) ? "" : active.indexOf(e) + 1 || i + 1}</span>
                    <span className="flex-1 min-w-0">
                      <span className="flex items-center gap-2"><Pill>{e.severity}</Pill><span className="text-xs text-muted num">{e.id}</span></span>
                      <span className="block text-sm font-medium mt-1 truncate">{e.title}</span>
                      <span className="block text-xs text-muted mt-0.5">{e.status}{e.team ? `, ${d?.teams.find((t) => t.id === e.team)?.name}` : ""}</span>
                    </span>
                    <span className="text-xs num text-right shrink-0"><Due at={e.respond_by} done={CLOSED(e) || !!e.team} /></span>
                  </button>
                </li>
              );
            })}
          </ul>
        </Card>

        <div className="col-span-12 lg:col-span-7 flex flex-col gap-5">
          <div className="border border-rule rounded-lg overflow-hidden bg-card">
            <CityMap mode="planner" pins={pins} onAssetClick={(id) => setSel(id)} className="relative h-[300px]" showSilentLabels={false} />
          </div>
          {cur && d && <Detail key={cur.id} e={cur} board={d} />}
        </div>
      </div>

      {d && (
        <Card title="Response teams">
          <table className="w-full text-sm">
            <thead><tr><th className={TH}>Team</th><th className={TH}>Handles</th><th className={TH}>Base</th><th className={TH}>Crew</th><th className={TH}>Now</th></tr></thead>
            <tbody>
              {d.teams.map((t) => (
                <tr key={t.id} className="border-b border-rule last:border-0">
                  <td className={`${TD} font-medium`}>{t.name}</td>
                  <td className={`${TD} text-[13px] text-ink-2`}>{t.skills.join(", ")}</td>
                  <td className={`${TD} text-[13px] text-ink-2`}>{t.base}</td>
                  <td className={`${TD} num`}>{t.crew}</td>
                  <td className={TD}>{t.busy_with ? <button type="button" onClick={() => setSel(t.busy_with)} className="text-accent font-medium hover:underline">On {t.busy_with}</button> : <Pill tone="ok">Free</Pill>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}

function RainLine({ d }: { d: EmergencyBoard }) {
  return (
    <p className="flex items-center gap-2 text-sm text-ink-2">
      <CloudRain size={16} aria-hidden className="text-accent" />
      {d.rain.active ? <>Heavy rain forecast: {d.rain.max_mm} mm on {d.rain.max_day} ({d.rain.source}). Forecast escalations are listed below.</>
        : <>No heavy rain in the 3-day forecast ({d.rain.source}), so no forecast escalations. Registered incidents still appear.</>}
    </p>
  );
}

function Detail({ e, board }: { e: Emergency; board: EmergencyBoard }) {
  const can = useCanAct();
  const reduce = useReducedMotion();
  const [team, setTeam] = useState(e.recommended?.team_id ?? board.teams.find((t) => !t.busy_with)?.id ?? "");
  const [note, setNote] = useState("");
  const dispatch = useAct(() => ops.dispatch(e.id, team), REFRESH);
  const advance = useAct(() => ops.advance(e.id, e.next_status!, note), REFRESH, () => setNote(""));
  const step = board.lifecycle.indexOf(e.status);
  const teamName = board.teams.find((t) => t.id === e.team)?.name;

  return (
    <>
      <Card title={e.title} aside={<Pill>{e.severity}</Pill>}>
        <div className="p-4 flex flex-col gap-4">
          <p className="text-sm text-ink-2">{e.description || e.location}</p>
          <dl className="grid grid-cols-3 gap-3 text-sm">
            <div><dt className="text-xs text-muted">Where</dt><dd className="font-medium">{e.zone_name || e.location}</dd></div>
            <div><dt className="text-xs text-muted">People served</dt><dd className="font-medium num">{int(e.affected_people)}</dd></div>
            <div><dt className="text-xs text-muted">Respond by ({board.response_hours[e.severity]} h)</dt><dd className="font-medium num"><Due at={e.respond_by} done={CLOSED(e)} /></dd></div>
            <div><dt className="text-xs text-muted">Source</dt><dd className="font-medium">{e.source === "forecast" ? "Rain forecast" : `Registered by ${e.reported_by}`}</dd></div>
            <div><dt className="text-xs text-muted">Opened</dt><dd className="font-medium">{ago(e.created_at)}</dd></div>
            <div><dt className="text-xs text-muted">Escalation level</dt><dd className={`font-medium num ${e.escalation ? "text-warn" : ""}`}>{e.escalation}</dd></div>
          </dl>

          <div>
            <p className="text-xs text-muted mb-2">Response score: how the {e.score} is made</p>
            <ul className="flex flex-col gap-1.5">
              {e.breakdown.map((b, i) => (
                <li key={b.factor} className="grid grid-cols-[1fr_140px_52px] items-center gap-3 text-sm">
                  <span>{b.factor} <span className="text-muted num">({int(b.value)})</span></span>
                  <span className="h-1.5 rounded-full bg-paper-2 overflow-hidden">
                    <motion.span className="block h-full bg-accent" initial={reduce ? false : { width: 0 }}
                      animate={{ width: `${(b.points / (b.weight * 100)) * 100}%` }} transition={{ duration: 0.5, delay: reduce ? 0 : i * 0.08 }} />
                  </span>
                  <span className="num text-right">{b.points.toFixed(1)}</span>
                </li>
              ))}
              <li className="grid grid-cols-[1fr_52px] gap-3 text-sm font-semibold border-t border-rule pt-1.5">
                <span>Total, rounded <span className="text-xs text-muted font-normal">(75 or more is Critical, 50 or more High)</span></span><span className="num text-right">{e.score}</span>
              </li>
            </ul>
          </div>

          <ol aria-label="Lifecycle" className="flex flex-wrap gap-1">
            {board.lifecycle.map((s, i) => (
              <li key={s} aria-current={i === step ? "step" : undefined}
                className={`text-2xs font-semibold px-2 py-1 rounded-full ${i < step ? "bg-accent-soft text-accent-2" : i === step ? "bg-accent text-white" : "bg-paper-2 text-muted"}`}>{s}</li>
            ))}
          </ol>
        </div>

        {can && !CLOSED(e) && (
          <div className="px-4 py-4 border-t border-rule bg-paper flex flex-col gap-3">
            {!e.team ? (
              <>
                {e.recommended && (
                  <p className="text-sm"><span className="font-medium">Recommended:</span> {e.recommended.name}, {e.recommended.km} km away{e.recommended.skill_match ? ", handles this type" : ", nearest free team (no exact skill match)"}.</p>
                )}
                <div className="flex items-end gap-2">
                  <Field label="Team" htmlFor="em-team">
                    <select id="em-team" className={INPUT} value={team} onChange={(ev) => setTeam(ev.target.value)}>
                      {board.teams.map((t) => <option key={t.id} value={t.id} disabled={!!t.busy_with}>{t.name}{t.busy_with ? ` (on ${t.busy_with})` : ""}</option>)}
                    </select>
                  </Field>
                  <Btn busy={dispatch.isPending} disabled={!team} onClick={() => dispatch.mutate(undefined)}>Dispatch</Btn>
                </div>
              </>
            ) : <p className="text-sm"><span className="font-medium">{teamName}</span> is on this.</p>}
            {e.next_status && (e.team || ["Verification", "Priority Assessment"].includes(e.next_status)) && (
              <div className="flex items-end gap-2">
                <Field label="Note (optional)" htmlFor="em-note">
                  <input id="em-note" className={INPUT} value={note} onChange={(ev) => setNote(ev.target.value)} />
                </Field>
                <Btn kind="line" busy={advance.isPending} onClick={() => advance.mutate(undefined)}>Move to {e.next_status}</Btn>
              </div>
            )}
            <ActError text={dispatch.errorText ?? advance.errorText} />
          </div>
        )}
        {can && e.status === "Resolved" && (
          <div className="px-4 py-4 border-t border-rule bg-paper flex flex-col gap-2">
            <Btn kind="line" busy={advance.isPending} onClick={() => advance.mutate(undefined)} className="w-fit">Verify closure</Btn>
            <span className="text-xs text-muted">Only the commissioner can verify closure.</span>
            <ActError text={advance.errorText} />
          </div>
        )}
      </Card>
      <Card title="History"><Timeline items={e.history} /></Card>
    </>
  );
}

const SCALE = ["", "Very low", "Low", "Medium", "High", "Very high"];

function Register({ types, onDone }: { types: string[]; onDone: (id: string) => void }) {
  const reduce = useReducedMotion();
  const [f, setF] = useState<IncidentBody>({ title: "", type: types[0], location: "", lon: 74.8452, lat: 12.8862, description: "",
    affected_people: 500, safety: 3, importance: 3, access: 3 });
  const set = <K extends keyof IncidentBody>(k: K, v: IncidentBody[K]) => setF((x) => ({ ...x, [k]: v }));
  const send = useAct(() => ops.registerEmergency(f), REFRESH, (r) => onDone(r.id));
  // The same weights the server uses, so the preview matches what it will store.
  const preview = Math.round(35 * f.safety / 5 + 25 * f.importance / 5 + 15 * f.access / 5 + 25 * Math.min(1, Math.log10(1 + f.affected_people) / 4));

  return (
    <motion.div initial={reduce ? false : { opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
      <Card title="Register an emergency">
        <form className="p-4 grid grid-cols-12 gap-4" onSubmit={(ev) => { ev.preventDefault(); send.mutate(undefined); }}>
          <div className="col-span-12 md:col-span-6 flex flex-col gap-3">
            <Field label="What happened" htmlFor="r-title"><input id="r-title" required className={INPUT} value={f.title} onChange={(e) => set("title", e.target.value)} placeholder="Tree down across the road" /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Type" htmlFor="r-type">
                <select id="r-type" className={INPUT} value={f.type} onChange={(e) => set("type", e.target.value)}>{types.map((t) => <option key={t}>{t}</option>)}</select>
              </Field>
              <Field label="Place name" htmlFor="r-loc"><input id="r-loc" required className={INPUT} value={f.location} onChange={(e) => set("location", e.target.value)} placeholder="Bejai Circle" /></Field>
            </div>
            <Field label="Details" htmlFor="r-desc"><textarea id="r-desc" rows={2} className={AREA} value={f.description} onChange={(e) => set("description", e.target.value)} /></Field>
            <Field label="People affected" htmlFor="r-people"><input id="r-people" type="number" min={0} className={INPUT} value={f.affected_people} onChange={(e) => set("affected_people", Number(e.target.value) || 0)} /></Field>
            {(["safety", "importance", "access"] as const).map((k) => (
              <Field key={k} htmlFor={`r-${k}`} label={{ safety: "Danger to life", importance: "Importance of the asset", access: "Access blocked" }[k]}>
                <span className="flex items-center gap-3">
                  <input id={`r-${k}`} type="range" min={1} max={5} value={f[k]} onChange={(e) => set(k, Number(e.target.value))} className="flex-1 accent-[var(--color-accent)]" />
                  <span className="text-sm w-20 num">{SCALE[f[k]]}</span>
                </span>
              </Field>
            ))}
          </div>
          <div className="col-span-12 md:col-span-6 flex flex-col gap-3">
            <Field label="Location" hint="Drag the pin. It must fall inside a demo zone.">
              <MiniMapPicker lonlat={[f.lon, f.lat]} onMove={(lon, lat) => setF((x) => ({ ...x, lon, lat }))} className="h-56 rounded-md overflow-hidden border border-rule" />
            </Field>
            <p className="text-sm">Response score <span className="font-bold num text-lg">{preview}</span>
              <span className="text-muted">, {preview >= 75 ? "Critical" : preview >= 50 ? "High" : "Moderate"}. The server recalculates it when you register.</span></p>
            <div><Btn type="submit" busy={send.isPending}>Register emergency</Btn></div>
            <ActError text={send.errorText} />
          </div>
        </form>
      </Card>
    </motion.div>
  );
}
