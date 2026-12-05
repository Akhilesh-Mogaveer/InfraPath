/** The citizen pages' language picker: a small button with the current language's own name, opening a list. */
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Check, Languages } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { LANGS, useLang, useT } from "../../lib/i18n";

export function LangSwitch({ align = "right" }: { align?: "left" | "right" }) {
  const t = useT();
  const { lang, setLang } = useLang();
  const [open, setOpen] = useState(false);
  const reduce = useReducedMotion();
  const box = useRef<HTMLDivElement>(null);
  const id = useId();
  const current = LANGS.find((l) => l.id === lang)!;

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc); };
  }, [open]);

  return (
    <div ref={box} className="relative">
      <button type="button" aria-haspopup="true" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}
        aria-label={`${t("lang.label")}: ${current.native}`}
        className="btn h-8 px-2.5 inline-flex items-center gap-1.5 rounded-md border border-rule bg-card text-[13px] font-medium text-ink-2 hover:text-ink hover:border-rule-2">
        <Languages size={15} aria-hidden />{current.native}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div id={id} role="radiogroup" aria-label={t("lang.label")}
            initial={reduce ? false : { opacity: 0, y: -4, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: -4, scale: 0.97 }} transition={{ duration: 0.16, ease: [0.25, 1, 0.5, 1] }}
            style={{ transformOrigin: align === "right" ? "top right" : "top left" }}
            className={`absolute z-50 mt-1.5 ${align === "right" ? "right-0" : "left-0"} w-60 rounded-lg bg-card border border-rule shadow-[var(--shadow-sheet)] p-1.5`}>
            {LANGS.map((l) => (
              <button key={l.id} type="button" role="radio" aria-checked={l.id === lang} lang={l.id}
                onClick={() => { setLang(l.id); setOpen(false); }}
                className="relative w-full flex items-center gap-3 px-2.5 py-2 rounded-md text-left hover:bg-paper">
                {l.id === lang && <motion.span layoutId="lang-plate" className="absolute inset-0 rounded-md bg-accent-soft" transition={{ duration: 0.2 }} />}
                <span className="relative flex-1">
                  <span className="block text-sm font-semibold">{l.native}</span>
                  <span className="block text-xs text-muted">{l.english}</span>
                </span>
                {l.id === lang && <Check size={15} className="relative text-accent" aria-hidden />}
              </button>
            ))}
            <p className="px-2.5 pt-1.5 pb-1 text-[11px] leading-4 text-muted border-t border-rule mt-1">{t("lang.note")}</p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
