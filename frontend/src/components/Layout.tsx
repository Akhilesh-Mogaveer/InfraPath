/** Shared page structure: a title row with its actions, a row of figures, cards, and the lead recommendation. */
import { motion, useReducedMotion } from "framer-motion";
import { useEffect, useState } from "react";
import { RISK_COLORS, RISK_LABELS } from "../lib/format";
import { HowButton } from "./LiveCalc";

export function PageHeader({ title, sub, children }: { title: React.ReactNode; sub?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <section className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-[28px] leading-[34px] font-bold tracking-[-0.02em]">{title}</h1>
        {sub && <p className="text-sm text-muted num mt-1 max-w-[72ch]">{sub}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </section>
  );
}

export type Figure = {
  label: string;
  value: React.ReactNode;
  aside?: React.ReactNode;
  bar?: React.ReactNode;
  note?: React.ReactNode;
};

/** Figures in one open row, divided by rules rather than boxed: they support the page, they are not the page. */
export function SummaryStrip({ items, label }: { items: Figure[]; label: string }) {
  return (
    <section aria-label={label} className="grid border-y border-rule" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
      {items.map((f) => (
        <div key={f.label} className="py-4 pr-5 pl-5 first:pl-0 border-l border-rule first:border-l-0 flex flex-col gap-1.5 min-w-0">
          <span className="text-xs font-medium text-muted">{f.label}</span>
          <div className="flex flex-wrap items-baseline gap-x-2">
            <span className="text-[22px] leading-7 font-bold tracking-[-0.01em] num">{f.value}</span>
            {f.aside && <span className="text-[13px] text-ink-2 num">{f.aside}</span>}
          </div>
          {f.bar}
          {f.note && <span className="text-[13px] leading-[18px] text-muted num">{f.note}</span>}
        </div>
      ))}
    </section>
  );
}

/** A thin share bar: filled part in ink, the rest recessed. */
export function ShareBar({ share, tone = "ink" }: { share: number; tone?: "ink" | "muted" }) {
  return (
    <div className="w-full h-1.5 bg-paper-2 rounded-full overflow-hidden">
      <div className={`h-full ${tone === "ink" ? "bg-ink" : "bg-muted"}`} style={{ width: `${Math.max(0, Math.min(1, share)) * 100}%` }} />
    </div>
  );
}

/** A white sheet with an optional title row. */
export function Card({ title, aside, children, className = "", bodyClass = "" }:
  { title?: React.ReactNode; aside?: React.ReactNode; children: React.ReactNode; className?: string; bodyClass?: string }) {
  return (
    <div className={`border border-rule rounded-lg bg-card overflow-hidden ${className}`}>
      {title && (
        <div className="px-4 py-3 border-b border-rule flex items-baseline justify-between gap-3">
          <h2 className="text-[15px] leading-[22px] font-semibold">{title}</h2>
          {aside && <span className="text-[13px] text-muted num">{aside}</span>}
        </div>
      )}
      <div className={bodyClass}>{children}</div>
    </div>
  );
}

export type Fact = { label: string; value: React.ReactNode };

/**
 * The one statement each decision page opens with: which job to start with, why, and how risky it is.
 * The dial is the page's single moment of motion on load: it draws to the job's Priority index.
 */
export function Lead({ name, reason, index, rc, facts, onOpen, openLabel = "Open job", loading, onHow }: {
  name?: string; reason?: string; index?: number; rc?: number; facts?: Fact[];
  onOpen?: () => void; openLabel?: string; loading?: boolean; onHow?: () => void;
}) {
  if (loading || !name) return <div className="h-[190px] rounded-lg skeleton" aria-hidden />;
  return (
    <section aria-label="Where to start" className="rounded-lg bg-paper p-5 flex flex-col gap-4">
      <div className="flex items-start gap-5">
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-semibold text-accent">Start with</p>
          <h2 className="text-[22px] leading-[28px] font-bold tracking-[-0.02em] mt-1 line-clamp-2">{name}</h2>
          {reason && <p className="text-sm leading-[21px] text-ink-2 mt-1.5 max-w-[72ch] line-clamp-2" title={reason}>{reason}</p>}
        </div>
        {index != null && rc != null && (
          <div className="shrink-0 flex flex-col items-center gap-1.5">
            <Dial index={index} rc={rc} />
            {onHow && <HowButton onClick={onHow} label="How it's scored" />}
          </div>
        )}
      </div>
      <div className="flex items-end gap-6 pt-4 border-t border-rule">
        {facts && facts.length > 0 && (
          <dl className="flex-1 min-w-0 flex flex-wrap gap-x-7 gap-y-2">
            {facts.map((f) => (
              <div key={f.label} className="min-w-0">
                <dt className="text-2xs font-medium text-muted">{f.label}</dt>
                <dd className="text-[13px] font-semibold num mt-0.5">{f.value}</dd>
              </div>
            ))}
          </dl>
        )}
        {onOpen && (
          <button type="button" onClick={onOpen}
            className="btn ml-auto shrink-0 inline-flex items-center px-4 h-9 rounded-md bg-accent text-white text-sm font-semibold hover:bg-accent-2">
            {openLabel}
          </button>
        )}
      </div>
    </section>
  );
}

/** A 270-degree dial for a 0-100 Priority index, in the job's risk colour. */
function Dial({ index, rc }: { index: number; rc: number }) {
  const reduce = useReducedMotion();
  const r = 34, c = 2 * Math.PI * r, arc = c * 0.75;
  const shown = useCountUp(Math.round(index), reduce ? 0 : 700);
  return (
    <figure className="shrink-0 relative w-[84px] h-[84px]" aria-label={`Priority index ${Math.round(index)} of 100, ${RISK_LABELS[rc]}`}>
      <svg viewBox="0 0 92 92" className="w-full h-full -rotate-[225deg]" aria-hidden>
        <circle cx="46" cy="46" r={r} fill="none" stroke="var(--color-rule)" strokeWidth="7" strokeLinecap="round" strokeDasharray={`${arc} ${c}`} />
        <motion.circle cx="46" cy="46" r={r} fill="none" stroke={RISK_COLORS[rc]} strokeWidth="7" strokeLinecap="round"
          strokeDasharray={`${arc} ${c}`}
          initial={{ strokeDashoffset: reduce ? arc * (1 - index / 100) : arc }}
          animate={{ strokeDashoffset: arc * (1 - Math.min(100, index) / 100) }}
          transition={{ duration: 0.7, ease: [0.25, 1, 0.5, 1], delay: 0.1 }} />
      </svg>
      <figcaption className="absolute inset-0 flex flex-col items-center justify-center pt-1">
        <span className="text-[24px] leading-none font-bold num tracking-[-0.02em]">{shown}</span>
        <span className="text-2xs font-medium text-muted mt-1">{RISK_LABELS[rc]}</span>
      </figcaption>
    </figure>
  );
}

function useCountUp(to: number, ms: number) {
  const [v, setV] = useState(ms ? 0 : to);
  useEffect(() => {
    if (!ms) { setV(to); return; }
    let raf = 0; const t0 = performance.now();
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0 - 100) / ms);
      setV(Math.round(to * (1 - Math.pow(1 - Math.max(0, k), 4))));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [to, ms]);
  return v;
}
