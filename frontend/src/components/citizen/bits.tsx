/** Small pieces the citizen pages share, all in the chosen language. */
import { animate, motion, useReducedMotion } from "framer-motion";
import { Check } from "lucide-react";
import { useEffect, useRef } from "react";
import type { WorkflowEvent } from "../../lib/api";
import { agoL, dateL, trAction, tv, useT } from "../../lib/i18n";
import { Pill, STATUS_TONE } from "../Ops";

export const LIFE = ["Submitted", "Under Review", "Assigned", "In Progress", "Resolved"] as const;
export const stepOf = (status: string) => LIFE.indexOf(status as (typeof LIFE)[number]);

export function StatusPill({ status }: { status: string }) {
  const t = useT();
  return <Pill tone={STATUS_TONE[status] ?? "plain"}>{tv(t, "st", status)}</Pill>;
}

/** A number that counts up from zero the first time it appears. */
export function CountUp({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const reduce = useReducedMotion();
  const t = useT();
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fmt = (n: number) => new Intl.NumberFormat(t.locale).format(Math.round(n));
    if (reduce) { el.textContent = fmt(value); return; }
    const c = animate(0, value, { duration: 0.7, ease: [0.25, 1, 0.5, 1], onUpdate: (v) => { el.textContent = fmt(v); } });
    return () => c.stop();
  }, [value, reduce, t.locale]);
  return <span ref={ref} className="num">0</span>;
}

/** Five short segments showing how far a report has got. */
export function MiniProgress({ status, className = "" }: { status: string; className?: string }) {
  const at = stepOf(status);
  const reduce = useReducedMotion();
  if (status === "Rejected") return null;
  return (
    <span aria-hidden className={`grid grid-cols-5 gap-0.5 ${className}`}>
      {LIFE.map((s, i) => (
        <span key={s} className="h-1 rounded-full bg-rule overflow-hidden">
          <motion.span className={`block h-full ${status === "Resolved" ? "bg-ok" : "bg-accent"}`} initial={reduce ? false : { width: 0 }}
            animate={{ width: i <= at ? "100%" : 0 }} transition={{ duration: 0.3, delay: reduce ? 0 : 0.15 + i * 0.06 }} />
        </span>
      ))}
    </span>
  );
}

/** The lifecycle with the current step marked, for one report. */
export function Progress({ status }: { status: string }) {
  const t = useT();
  const reduce = useReducedMotion();
  const at = stepOf(status);
  return (
    <>
    <ol aria-label={t("d.progress")} className="grid grid-cols-5 gap-1.5">
      {LIFE.map((s, i) => {
        const done = i < at, now = i === at;
        return (
          <li key={s} aria-current={now ? "step" : undefined} className="flex flex-col gap-2">
            <span className="h-1.5 rounded-full bg-rule overflow-hidden">
              <motion.span className={`block h-full rounded-full ${status === "Resolved" ? "bg-ok" : "bg-accent"}`} initial={reduce ? false : { width: 0 }}
                animate={{ width: i <= at ? "100%" : 0 }} transition={{ duration: 0.35, delay: reduce ? 0 : 0.1 + i * 0.1, ease: [0.25, 1, 0.5, 1] }} />
            </span>
            <span className={`hidden sm:flex text-xs leading-4 items-start gap-1 break-words ${i <= at ? "text-ink font-medium" : "text-muted"}`}>
              {done && <Check size={12} aria-hidden className="text-accent mt-0.5 shrink-0" />}
              {now && status !== "Resolved" && (
                <span aria-hidden className="relative mt-1 w-2 h-2 shrink-0">
                  {!reduce && <span className="absolute inset-0 rounded-full bg-accent/40 animate-ping" />}
                  <span className="absolute inset-0 rounded-full bg-accent" />
                </span>
              )}
              {now && status === "Resolved" && <Check size={12} aria-hidden className="text-ok mt-0.5 shrink-0" />}
              {tv(t, "st", s)}
            </span>
          </li>
        );
      })}
    </ol>
    <p aria-hidden className="sm:hidden mt-2.5 text-sm font-semibold flex items-center gap-2">
      <span className={`w-2 h-2 rounded-full ${status === "Resolved" ? "bg-ok" : "bg-accent"}`} />{tv(t, "st", status)}
      <span className="ml-auto text-xs text-muted font-normal num">{at + 1} / {LIFE.length}</span>
    </p>
    </>
  );
}

/** The history of one case, in the chosen language. Notes written by staff stay as they wrote them. */
export function CitizenTimeline({ items }: { items: (WorkflowEvent & { mine?: boolean })[] }) {
  const t = useT();
  const reduce = useReducedMotion();
  if (!items.length) return <p className="text-sm text-muted px-4 py-3">{t("ev.empty")}</p>;
  return (
    <ol className="px-4 py-4 flex flex-col">
      {items.map((h, i) => (
        <motion.li key={`${h.at}-${i}`} initial={reduce ? false : { opacity: 0, x: -4 }} animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.22, delay: reduce ? 0 : Math.min(i, 8) * 0.04 }} className="relative pl-6 pb-5 last:pb-0">
          <span aria-hidden className={`absolute left-0 top-1 w-3 h-3 rounded-full border-2 border-card ring-1 ${h.mine ? "bg-ink-2 ring-ink-2/30" : h.status === "Resolved" ? "bg-ok ring-ok/30" : h.status ? "bg-accent ring-accent/30" : "bg-rule-2 ring-rule-2"}`} />
          {i < items.length - 1 && <span aria-hidden className="absolute left-[5.5px] top-4 bottom-0 w-px bg-rule" />}
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <span className="text-sm font-medium">{h.mine ? h.action : trAction(t, h.action)}</span>
            {h.status && <StatusPill status={h.status} />}
          </div>
          <p className="text-xs text-muted mt-0.5">
            {h.actor}{h.data?.seeded ? ` (${t("ev.demo")})` : ""}, <time dateTime={h.at} title={dateL(t, h.at, true)}>{agoL(t, h.at)}</time>
          </p>
          {h.note && <p className="text-[13px] text-ink-2 mt-1">{h.note}</p>}
          {h.photo_url && <img src={h.photo_url} alt={t("ev.photoAlt")} className="mt-2 w-40 h-28 object-cover rounded-md border border-rule" />}
        </motion.li>
      ))}
    </ol>
  );
}
