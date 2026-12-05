import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useEffect } from "react";
import { useToast } from "../lib/store";

/** Confirms a recorded action, for example "Audit record OVR-0007 created." Clears itself after 5 s. */
export function Toaster() {
  const { toast, clear } = useToast();
  const reduce = useReducedMotion();
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(clear, 5000);
    return () => clearTimeout(t);
  }, [toast, clear]);
  return (
    <div role="status" aria-live="polite" className="fixed bottom-12 left-1/2 -translate-x-1/2 z-[60] pointer-events-none">
      <AnimatePresence>
        {toast && (
          <motion.div key={toast.key}
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: "easeOut" }}
            className="pointer-events-auto flex items-center gap-4 bg-ink text-paper text-sm px-4 py-2.5 rounded-sm">
            <span>{toast.text}</span>
            <button onClick={clear} className="text-xs underline underline-offset-2 opacity-80 hover:opacity-100">Dismiss</button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
