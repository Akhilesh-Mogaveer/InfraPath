/**
 * Report a problem, signed in, in four short steps: what, where, photo and note, then a check before sending.
 * The report is tied to the account on the server, so it appears under My reports and every change the city
 * makes to it comes back as an update. All wording follows the citizen's chosen language.
 */
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowLeft, ArrowRight, Building2, Construction, Crosshair, Droplets, ImagePlus, LightbulbOff, Send, Waves, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { CitizenPortalShell } from "../../components/citizen/CitizenPortalShell";
import { MiniMapPicker } from "../../components/MiniMapPicker";
import { ActError, AREA, useAct } from "../../components/Ops";
import { ops } from "../../lib/api";
import { tv, useT, type Key } from "../../lib/i18n";

const START: [number, number] = [74.8562, 12.8698];
const CATS: { id: string; icon: typeof Construction }[] = [
  { id: "pothole", icon: Construction },
  { id: "drain_blockage", icon: Waves },
  { id: "streetlight_out", icon: LightbulbOff },
  { id: "water_leak", icon: Droplets },
  { id: "building_damage", icon: Building2 },
];
const STEPS: Key[] = ["rp.step.what", "rp.step.where", "rp.step.photo", "rp.step.review"];
const EASE = [0.25, 1, 0.5, 1] as const;

export function CitizenReportPage() {
  const t = useT();
  const reduce = useReducedMotion();
  const [step, setStep] = useState(0);
  const [dir, setDir] = useState(1);
  const [category, setCategory] = useState("pothole");
  const [where, setWhere] = useState<[number, number]>(START);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [locating, setLocating] = useState(false);
  const [locErr, setLocErr] = useState<Key | null>(null);
  const [note, setNote] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const preview = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  const fileRef = useRef<HTMLInputElement>(null);
  const headRef = useRef<HTMLHeadingElement>(null);
  const send = useAct((fd: FormData) => ops.report(fd), [["my-reports"]]);
  const r = send.data;

  const go = (n: number) => { setDir(n > step ? 1 : -1); setStep(n); };
  useEffect(() => { headRef.current?.focus({ preventScroll: true }); }, [step]);

  const locate = () => {
    if (!navigator.geolocation) return setLocErr("rp.noGeo");
    setLocating(true);
    setLocErr(null);
    navigator.geolocation.getCurrentPosition(
      (p) => { setWhere([p.coords.longitude, p.coords.latitude]); setAccuracy(p.coords.accuracy); setLocating(false); },
      () => { setLocErr("rp.locErr"); setLocating(false); },
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  };

  const submit = () => {
    const fd = new FormData();
    fd.append("lon", String(where[0]));
    fd.append("lat", String(where[1]));
    fd.append("category", category);
    fd.append("note", note);
    if (accuracy != null) fd.append("gps_accuracy_m", String(Math.round(accuracy)));
    if (photo) fd.append("photo", photo);
    send.mutate(fd);
  };

  const again = () => { send.reset(); setNote(""); setPhoto(null); setAccuracy(null); setWhere(START); setDir(-1); setStep(0); };

  if (r) return <CitizenPortalShell><Sent r={r} onAgain={again} /></CitizenPortalShell>;

  const slide = {
    enter: (d: number) => (reduce ? { opacity: 0 } : { opacity: 0, x: d * 40 }),
    center: { opacity: 1, x: 0 },
    exit: (d: number) => (reduce ? { opacity: 0 } : { opacity: 0, x: d * -40 }),
  };
  const CatIcon = CATS.find((c) => c.id === category)!.icon;

  return (
    <CitizenPortalShell>
      <div className="max-w-xl mx-auto">
        <h1 className="text-[26px] leading-8 font-bold tracking-[-0.02em]">{t("rp.title")}</h1>
        <p className="text-sm text-muted mt-1">{t("rp.sub")}</p>

        <ol aria-label={t("rp.stepOf", { n: step + 1, total: STEPS.length })} className="mt-5 grid grid-cols-4 gap-1.5">
          {STEPS.map((s, i) => (
            <li key={s} aria-current={i === step ? "step" : undefined}>
              <button type="button" disabled={i > step} onClick={() => go(i)} className="w-full text-left group disabled:cursor-default">
                <span className="block h-1 rounded-full bg-rule overflow-hidden">
                  <motion.span className="block h-full bg-accent rounded-full" initial={false}
                    animate={{ width: i < step ? "100%" : i === step ? "50%" : "0%" }} transition={{ duration: reduce ? 0 : 0.35, ease: EASE }} />
                </span>
                <span className={`block mt-1.5 text-xs font-medium ${i === step ? "text-ink" : i < step ? "text-ink-2 group-hover:text-accent" : "text-muted"}`}>
                  <span className="num">{i + 1}</span> {t(s)}
                </span>
              </button>
            </li>
          ))}
        </ol>

        <div className="relative mt-6 min-h-[360px]">
          <AnimatePresence mode="wait" custom={dir} initial={false}>
            <motion.section key={step} custom={dir} variants={slide} initial="enter" animate="center" exit="exit"
              transition={{ duration: 0.22, ease: EASE }} aria-labelledby="rp-q">
              <h2 id="rp-q" ref={headRef} tabIndex={-1} className="text-[19px] font-semibold tracking-[-0.01em] outline-none">
                {t(["rp.whatQ", "rp.whereQ", "rp.photoQ", "rp.reviewQ"][step] as Key)}
              </h2>

              {step === 0 && (
                <div role="radiogroup" aria-labelledby="rp-q" className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {CATS.map(({ id, icon: Icon }, i) => {
                    const on = category === id;
                    return (
                      <motion.button key={id} type="button" role="radio" aria-checked={on}
                        onClick={() => { setCategory(id); }}
                        onDoubleClick={() => go(1)}
                        initial={reduce ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.25, delay: reduce ? 0 : i * 0.035, ease: EASE }}
                        whileTap={reduce ? undefined : { scale: 0.98 }}
                        className={`relative flex items-start gap-3 p-3.5 rounded-lg border text-left transition-colors ${on ? "border-accent bg-accent-soft" : "border-rule-2 bg-card hover:border-ink-2/30 hover:bg-paper"} ${i === 4 ? "sm:col-span-2" : ""}`}>
                        <span className={`shrink-0 w-10 h-10 rounded-md grid place-items-center transition-colors ${on ? "bg-accent text-white" : "bg-paper-2 text-ink-2"}`}><Icon size={20} aria-hidden /></span>
                        <span className="min-w-0">
                          <span className={`block text-[15px] font-semibold ${on ? "text-accent-2" : ""}`}>{t(`cat.${id}` as Key)}</span>
                          <span className="block text-[13px] text-muted mt-0.5">{t(`catHint.${id}` as Key)}</span>
                        </span>
                      </motion.button>
                    );
                  })}
                </div>
              )}

              {step === 1 && (
                <div className="mt-2">
                  <p className="text-sm text-muted">{t("rp.whereHint")}</p>
                  <MiniMapPicker key={where.join()} lonlat={where} onMove={(lon, lat) => { setWhere([lon, lat]); setAccuracy(null); }}
                    className="mt-3 h-72 rounded-lg overflow-hidden border border-rule" />
                  <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
                    <button type="button" onClick={locate} disabled={locating}
                      className="btn h-9 px-3 inline-flex items-center gap-2 rounded-md border border-rule-2 bg-card hover:bg-paper text-sm font-medium disabled:opacity-60">
                      <Crosshair size={15} aria-hidden className={locating ? "calc-spin" : ""} />{t("rp.locate")}
                    </button>
                    <span className="text-xs text-muted num">{where[1].toFixed(5)}, {where[0].toFixed(5)}</span>
                  </div>
                  <p aria-live="polite" className="text-[13px] mt-1.5 min-h-5">
                    {locErr ? <span className="text-warn">{t(locErr)}</span> : accuracy != null ? <span className="text-ok">{t("rp.located", { m: Math.round(accuracy) })}</span> : null}
                  </p>
                </div>
              )}

              {step === 2 && (
                <div className="mt-2 flex flex-col gap-4">
                  <p className="text-sm text-muted">{t("rp.photoHint")}</p>
                  <input ref={fileRef} id="cr-photo" type="file" accept="image/*" capture="environment" className="sr-only"
                    onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} />
                  {preview ? (
                    <motion.figure initial={reduce ? false : { opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} className="relative rounded-lg overflow-hidden border border-rule bg-paper-2">
                      <img src={preview} alt={t("rp.photoAlt")} className="w-full h-60 object-cover" />
                      <div className="absolute bottom-2 right-2 flex gap-1.5">
                        <label htmlFor="cr-photo" className="btn cursor-pointer h-8 px-3 inline-flex items-center rounded-md bg-card/95 backdrop-blur text-[13px] font-medium shadow-[var(--shadow-raise)]">{t("rp.change")}</label>
                        <button type="button" onClick={() => { setPhoto(null); if (fileRef.current) fileRef.current.value = ""; }}
                          className="btn h-8 px-2.5 inline-flex items-center gap-1 rounded-md bg-card/95 backdrop-blur text-[13px] font-medium shadow-[var(--shadow-raise)]"><X size={14} aria-hidden />{t("rp.remove")}</button>
                      </div>
                    </motion.figure>
                  ) : (
                    <label htmlFor="cr-photo"
                      className="cursor-pointer h-44 rounded-lg border-2 border-dashed border-rule-2 bg-card hover:border-accent hover:bg-accent-soft/40 transition-colors grid place-items-center text-center px-4">
                      <span>
                        <span className="mx-auto w-11 h-11 rounded-full bg-paper-2 grid place-items-center text-ink-2"><ImagePlus size={20} aria-hidden /></span>
                        <span className="block mt-2.5 text-sm font-semibold">{t("rp.choose")}</span>
                      </span>
                    </label>
                  )}
                  <div>
                    <label htmlFor="cr-note" className="block text-[13px] font-medium text-ink-2 mb-1.5">{t("rp.note")} <span className="text-muted font-normal">{t("rp.optional")}</span></label>
                    <textarea id="cr-note" rows={3} className={AREA} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("rp.notePh")} />
                  </div>
                </div>
              )}

              {step === 3 && (
                <div className="mt-4">
                  <dl className="rounded-lg border border-rule bg-card divide-y divide-rule">
                    <Row label={t("rp.reviewWhat")} onEdit={() => go(0)} edit={t("rp.edit")}>
                      <span className="inline-flex items-center gap-2"><CatIcon size={16} className="text-accent" aria-hidden />{tv(t, "cat", category)}</span>
                    </Row>
                    <Row label={t("rp.reviewWhere")} onEdit={() => go(1)} edit={t("rp.edit")}>
                      <span className="num">{where[1].toFixed(5)}, {where[0].toFixed(5)}</span>
                      {accuracy != null && <span className="block text-xs text-muted">{t("rp.located", { m: Math.round(accuracy) })}</span>}
                    </Row>
                    <Row label={t("rp.reviewPhoto")} onEdit={() => go(2)} edit={t("rp.edit")}>
                      {preview ? <img src={preview} alt={t("rp.photoAlt")} className="w-16 h-12 rounded object-cover border border-rule" /> : <span className="text-muted">{t("rp.noPhoto")}</span>}
                    </Row>
                    <Row label={t("rp.reviewNote")} onEdit={() => go(2)} edit={t("rp.edit")}>
                      {note.trim() ? <span className="break-words">{note}</span> : <span className="text-muted">{t("rp.noNote")}</span>}
                    </Row>
                  </dl>
                  <p className="text-[13px] text-muted mt-3 leading-5">{t("rp.privacy")}</p>
                </div>
              )}
            </motion.section>
          </AnimatePresence>
        </div>

        <ActError text={send.errorText} />
        <div className="sticky bottom-20 sm:bottom-4 mt-4 flex items-center gap-2 rounded-lg bg-card/95 backdrop-blur border border-rule shadow-[var(--shadow-raise)] p-2">
          <button type="button" onClick={() => go(step - 1)} disabled={step === 0}
            className="btn h-10 px-3.5 inline-flex items-center gap-1.5 rounded-md text-sm font-medium text-ink-2 hover:bg-paper disabled:opacity-0 disabled:pointer-events-none">
            <ArrowLeft size={16} aria-hidden />{t("rp.back")}
          </button>
          <span className="flex-1 text-center text-xs text-muted num">{t("rp.stepOf", { n: step + 1, total: STEPS.length })}</span>
          {step < 3 ? (
            <button type="button" onClick={() => go(step + 1)}
              className="btn h-10 px-4 inline-flex items-center gap-1.5 rounded-md bg-accent text-white hover:bg-accent-2 text-sm font-semibold">
              {t("rp.next")}<ArrowRight size={16} aria-hidden />
            </button>
          ) : (
            <button type="button" onClick={submit} disabled={send.isPending}
              className="btn h-10 px-4 inline-flex items-center gap-2 rounded-md bg-accent text-white hover:bg-accent-2 text-sm font-semibold disabled:opacity-70">
              {send.isPending ? <span className="calc-dots">{t("rp.sending")}</span> : <><Send size={15} aria-hidden />{t("rp.send")}</>}
            </button>
          )}
        </div>
      </div>
    </CitizenPortalShell>
  );
}

function Row({ label, children, onEdit, edit }: { label: string; children: React.ReactNode; onEdit: () => void; edit: string }) {
  return (
    <div className="flex items-start gap-3 px-4 py-3">
      <dt className="w-24 shrink-0 text-[13px] text-muted pt-0.5">{label}</dt>
      <dd className="flex-1 min-w-0 text-sm font-medium">{children}</dd>
      <button type="button" onClick={onEdit} className="text-[13px] font-semibold text-accent hover:underline">{edit}<span className="sr-only">: {label}</span></button>
    </div>
  );
}

type Result = Awaited<ReturnType<typeof ops.report>>;

function Sent({ r, onAgain }: { r: Result; onAgain: () => void }) {
  const t = useT();
  const reduce = useReducedMotion();
  const steps: Key[] = ["sent.n1", "sent.n2", "sent.n3", "sent.n4"];
  return (
    <section role="region" aria-label="Report sent" className="max-w-xl mx-auto">
      <div className="rounded-xl border border-rule bg-card p-6 sm:p-7 shadow-[var(--shadow-raise)]">
        <div className="flex items-center gap-3">
          <svg width="44" height="44" viewBox="0 0 44 44" aria-hidden>
            <motion.circle cx="22" cy="22" r="20" fill="none" stroke="var(--color-ok)" strokeWidth="2.5"
              initial={reduce ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.45, ease: EASE }} />
            <motion.path d="M13 22.5l6 6 12-13" fill="none" stroke="var(--color-ok)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"
              initial={reduce ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.3, delay: reduce ? 0 : 0.4, ease: EASE }} />
          </svg>
          <p className="text-sm"><span className="font-semibold text-ok">{t("sent.badge")}</span> <span className="text-muted num">{r.report_id}</span></p>
        </div>
        <h1 className="text-[22px] leading-7 font-bold tracking-[-0.01em] mt-4">{t(r.joined ? "sent.joined" : "sent.new", { id: r.case_id })}</h1>
        <div className="text-sm text-ink-2 mt-2 space-y-1.5 leading-6">
          <p>{t("sent.matched", { asset: r.asset_name })}{r.joined && r.report_count > 1 ? ` ${t("sent.others", { n: r.report_count - 1 })}` : ""}</p>
          <p>{r.rank ? t("sent.rank", { rank: r.rank, size: r.queue_size }) : t("sent.notQueued")}</p>
          <p>{t("sent.dept", { dept: tv(t, "dept", r.grievance.department), h: r.grievance.sla_hours })}</p>
        </div>

        <h2 className="text-[13px] font-semibold text-ink-2 mt-6">{t("sent.next")}</h2>
        <ol className="mt-3 relative">
          {steps.map((s, i) => (
            <motion.li key={s} initial={reduce ? false : { opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.25, delay: reduce ? 0 : 0.6 + i * 0.08, ease: EASE }}
              className="relative flex items-start gap-3 pb-3 last:pb-0">
              {i < steps.length - 1 && <span aria-hidden className="absolute left-[9px] top-5 bottom-0 w-px bg-rule-2" />}
              <span className={`relative shrink-0 w-[19px] h-[19px] rounded-full grid place-items-center text-[10px] font-bold num ${i === 0 ? "bg-accent text-white" : "bg-card border border-rule-2 text-muted"}`}>{i + 1}</span>
              <span className={`text-sm ${i === 0 ? "font-semibold" : "text-ink-2"}`}>{t(s)}</span>
            </motion.li>
          ))}
        </ol>

        <div className="flex flex-wrap gap-2 pt-6">
          <Link to={`/citizen/reports/${r.case_id}`} className="btn inline-flex items-center gap-1.5 h-10 px-4 rounded-md bg-accent text-white hover:bg-accent-2 text-sm font-semibold">
            {t("sent.follow")}<ArrowRight size={15} aria-hidden />
          </Link>
          <button type="button" onClick={onAgain} className="btn h-10 px-4 rounded-md border border-rule-2 bg-card hover:bg-paper text-sm font-semibold">{t("sent.again")}</button>
        </div>
      </div>
    </section>
  );
}
