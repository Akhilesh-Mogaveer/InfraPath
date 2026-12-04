import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useRef } from "react";
import type { QueueItem } from "../lib/api";
import { crewDays, dateTime, inr } from "../lib/format";
import { ContribBar } from "./ContribBar";
import { RiskBadge } from "./RiskBadge";
import { Skel } from "./States";

/** Hover or focus shows the ledger entry: reason, approver, who recorded it and when. */
export function OverrideTag({ o }: { o: NonNullable<QueueItem["override"]> }) {
  return (
    <span className="group relative inline-flex">
      <span tabIndex={0} aria-describedby={`tip-${o.id}`}
        className="text-2xs px-1.5 py-px rounded-sm border border-accent text-accent bg-accent-soft whitespace-nowrap">
        Overridden <span className="num">{o.from_rank} → {o.to_rank}</span>
      </span>
      <span role="tooltip" id={`tip-${o.id}`}
        className="invisible opacity-0 group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100 transition-opacity absolute z-30 left-0 top-5 w-72 bg-ink text-paper text-xs p-2.5 rounded-md">
        <span className="block font-medium">“{o.reason}”</span>
        <span className="block mt-1 opacity-80">Approved by {o.approver}, recorded by {o.author}</span>
        <span className="block opacity-80 num">{dateTime(o.created_at)} · {o.id} · policy v{o.policy_version}</span>
      </span>
    </span>
  );
}

/** F6: this job was lifted by the heavy-rain forecast for its zone. */
export function RainTag({ q }: { q: Pick<QueueItem, "dry_rank" | "rank"> }) {
  const up = q.dry_rank - q.rank;
  return (
    <span className="text-2xs px-1.5 py-px rounded-sm bg-f-monsoon/15 border border-f-monsoon text-ink whitespace-nowrap"
      title={up > 0 ? `Rank ${q.dry_rank} without the rain forecast` : "Rain-sensitive asset in a zone with heavy rain forecast"}>
      rain{up > 0 && <span className="num text-ink-2"> ↑{up}</span>}
    </span>
  );
}

export function QueueRow({ q, active, onOpen, onFocusRow }:
  { q: QueueItem; active: boolean; onOpen: () => void; onFocusRow?: () => void }) {
  return (
    <button
      data-row
      onClick={onOpen}
      onFocus={onFocusRow}
      aria-current={active || undefined}
      className={`w-full text-left grid grid-cols-[36px_1fr] gap-x-2 px-3 py-2.5 border-b border-rule transition-colors ${
        active ? "bg-accent-soft" : "hover:bg-paper-2"
      } focus-visible:outline-offset-[-2px]`}
    >
      <span className="num text-lg font-medium text-ink leading-6 text-right pr-1">{q.rank}</span>
      <span className="min-w-0">
        <span className="flex items-baseline gap-2">
          <span className="truncate font-medium">{q.name}</span>
          <span className="ml-auto shrink-0"><RiskBadge index={q.index} rc={q.risk_class} /></span>
        </span>
        <span className="block text-sm text-ink-2 mt-0.5 line-clamp-2">{q.reason}</span>
        <span className="flex items-end gap-3 mt-1.5">
          <ContribBar c={q.contributions} className="flex-1" />
          <span className="text-xs text-muted num whitespace-nowrap pb-px">{inr(q.cost_inr)} · {crewDays(q.crew_days)}</span>
        </span>
        {(q.override || q.provisional || q.escalated || q.cascade_from) && (
          <span className="flex flex-wrap gap-2 mt-1.5">
            {q.escalated && <RainTag q={q} />}
            {q.cascade_from && (
              <span className="text-2xs px-1.5 py-px rounded-sm border border-rule-2 text-ink-2 whitespace-nowrap"
                title={`Likelihood of failure raised by 0.5 because blocked drain ${q.cascade_from} is within 30 m`}>
                Raised by drain {q.cascade_from}
              </span>
            )}
            {q.override && <OverrideTag o={q.override} />}
            {q.provisional && <span className="text-2xs px-1.5 py-px rounded-sm border border-dashed border-ink-2 text-ink-2">Provisional asset</span>}
          </span>
        )}
      </span>
    </button>
  );
}

export function Queue({ items, loading, selected, onOpen }:
  { items?: QueueItem[]; loading: boolean; selected: string | null; onOpen: (q: QueueItem) => void }) {
  const ref = useRef<HTMLOListElement>(null);
  const reduce = useReducedMotion();
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const rows = Array.from(ref.current?.querySelectorAll<HTMLButtonElement>("[data-row]") ?? []);
    const i = rows.indexOf(document.activeElement as HTMLButtonElement);
    const next = rows[Math.max(0, Math.min(rows.length - 1, i + (e.key === "ArrowDown" ? 1 : -1)))];
    next?.focus();
    e.preventDefault();
  };
  if (loading) {
    return (
      <ol aria-busy className="flex flex-col">
        {Array.from({ length: 8 }).map((_, i) => (
          <li key={i} className="grid grid-cols-[36px_1fr] gap-x-2 px-3 py-3 border-b border-rule">
            <Skel w={18} h={18} className="justify-self-end" />
            <span className="flex flex-col gap-1.5"><Skel w="70%" h={14} /><Skel w="95%" h={11} /><Skel w="100%" h={6} /></span>
          </li>
        ))}
      </ol>
    );
  }
  if (!items?.length) {
    return <p className="p-6 text-sm text-ink-2">No assets need work under the current policy. Lower the condition threshold or check the data source.</p>;
  }
  return (
    <ol ref={ref} onKeyDown={onKey} aria-label="Maintenance queue, ranked" className="flex flex-col">
      <AnimatePresence initial={false}>
        {items.map((q) => (
          <motion.li
            key={q.asset_id}
            layout={reduce ? false : "position"}
            transition={{ duration: 0.2, ease: [0.25, 1, 0.5, 1] }}
            initial={reduce ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.12 } }}
          >
            <QueueRow q={q} active={selected === q.asset_id} onOpen={() => onOpen(q)} />
          </motion.li>
        ))}
      </AnimatePresence>
    </ol>
  );
}
