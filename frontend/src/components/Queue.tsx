import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useRef } from "react";
import type { QueueItem } from "../lib/api";
import { dateTime, inr } from "../lib/format";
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
        className="hidden group-hover:block group-focus-within:block absolute z-30 right-0 top-5 w-72 bg-ink text-paper text-xs p-2.5 rounded-md">
        <span className="block font-medium">“{o.reason}”</span>
        <span className="block mt-1 opacity-80">Approved by {o.approver}, recorded by {o.author}</span>
        <span className="block opacity-80 num">{dateTime(o.created_at)} · {o.id} · policy v{o.policy_version}</span>
      </span>
    </span>
  );
}

/** At most two tags per row, in this order: Overridden, rain, Provisional. The cascade note lives in the panel. */
function rowTags(q: QueueItem) {
  const tags: React.ReactNode[] = [];
  if (q.override) tags.push(<OverrideTag key="o" o={q.override} />);
  if (q.escalated) tags.push(<RainTag key="r" q={q} />);
  if (q.provisional) tags.push(<span key="p" className="text-2xs px-1.5 py-px rounded-sm border border-dashed border-ink-2 text-ink-2">Provisional asset</span>);
  return tags.slice(0, 2);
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

/** Column layout shared by the header and every row: rank, job, zone, risk, cost. */
const COLS = "grid grid-cols-[36px_minmax(0,1fr)_116px_92px_72px] items-center gap-x-3";

/** One line per job; the reason, score working and evidence open in the inspection panel. */
function QueueRow({ q, active, onOpen, onFocusRow }:
  { q: QueueItem; active: boolean; onOpen: () => void; onFocusRow?: () => void }) {
  return (
    <button
      data-row
      onClick={onOpen}
      onFocus={onFocusRow}
      aria-current={active || undefined}
      title={q.reason}
      className={`w-full text-left ${COLS} px-4 h-11 border-b border-rule transition-colors duration-100 ${
        active ? "bg-paper-2 shadow-[inset_3px_0_0_var(--color-accent)]" : "hover:bg-paper-2"
      } focus-visible:outline-offset-[-2px]`}
    >
      <span className="num text-sm text-muted text-right">{q.rank}</span>
      <span className="min-w-0 flex items-center gap-2">
        <span className={`truncate text-sm ${active ? "font-medium" : ""}`}>{q.name}</span>
        <span className="shrink-0 flex items-center gap-1.5">{rowTags(q)}</span>
      </span>
      <span className="truncate text-[13px] text-muted">{q.zone_name}</span>
      <span><RiskBadge index={q.index} rc={q.risk_class} /></span>
      <span className="num text-sm text-right whitespace-nowrap">{inr(q.cost_inr)}</span>
    </button>
  );
}

/** Column labels for the queue; the list below keeps its own list semantics. */
export function QueueHead() {
  return (
    <div aria-hidden className={`${COLS} px-4 py-2 border-b border-rule bg-paper text-xs text-muted`}>
      <span className="text-right">#</span><span>Job</span><span>Zone</span><span>Risk</span><span className="text-right">Cost</span>
    </div>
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
          <li key={i} className={`${COLS} px-4 h-11 border-b border-rule`}>
            <Skel w={18} h={14} className="justify-self-end" /><Skel w="80%" h={14} /><Skel w="70%" h={12} /><Skel w={60} h={12} /><Skel w={50} h={12} />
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
