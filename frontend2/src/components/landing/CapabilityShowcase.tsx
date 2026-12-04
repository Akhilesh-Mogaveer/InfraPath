import { AnimatePresence, motion, useInView, useReducedMotion } from "framer-motion";
import { useEffect, useMemo, useRef, useState } from "react";

type CapabilityTab = "inspection" | "geospatial" | "risk" | "priority";

const TABS: {
  id: CapabilityTab;
  num: string;
  title: string;
  subtitle: string;
}[] = [
  {
    id: "inspection",
    num: "01",
    title: "AI Infrastructure Inspection",
    subtitle: "Photograph-based pothole and crack identification with bounding-box confidence.",
  },
  {
    id: "geospatial",
    num: "02",
    title: "Geospatial Infrastructure Intelligence",
    subtitle: "GPS-based asset mapping, snap-to-asset resolution, and hotspot clustering.",
  },
  {
    id: "risk",
    num: "03",
    title: "Infrastructure Risk Assessment",
    subtitle: "Condition, traffic load, and historical maintenance trajectory analysis.",
  },
  {
    id: "priority",
    num: "04",
    title: "Explainable Maintenance Prioritization",
    subtitle: "Transparent multi-factor rankings backed by safety and citizen evidence.",
  },
];

const BUDGET_TASKS = [
  { id: "TSK-501", name: "Jyoti Circle Arterial Resurfacing", costLakh: 4.2, priority: 91, dept: "Roads" },
  { id: "TSK-502", name: "Pumpwell NH-66 Culvert Desilting", costLakh: 3.6, priority: 88, dept: "Drainage" },
  { id: "TSK-504", name: "Kadri Park 4-Pole Lighting Feeder", costLakh: 1.5, priority: 74, dept: "Electrical" },
  { id: "TSK-503", name: "Bejai Market Crack Sealing", costLakh: 5.8, priority: 69, dept: "Roads" },
  { id: "TSK-505", name: "Kottara Overpass Joint Repair", costLakh: 7.9, priority: 62, dept: "Bridges" },
];

function AnimatedNumber({ value, suffix = "", prefix = "" }: { value: number; suffix?: string; prefix?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.4 });
  const reduce = useReducedMotion();
  const [display, setDisplay] = useState(reduce ? value : 0);

  useEffect(() => {
    if (reduce) {
      setDisplay(value);
      return;
    }
    if (!inView) return;
    const start = performance.now();
    const duration = 650;
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(Math.round(value * eased));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [inView, value, reduce]);

  return (
    <span ref={ref} className="tabular-nums">
      {prefix}
      {display.toLocaleString("en-IN")}
      {suffix}
    </span>
  );
}

export function CapabilityShowcase() {
  const reduce = useReducedMotion();
  const [activeTab, setActiveTab] = useState<CapabilityTab>("inspection");
  const [selectedDefect, setSelectedDefect] = useState<"pothole" | "crack">("pothole");
  const [selectedHotspot, setSelectedHotspot] = useState<"A" | "B" | "C">("A");
  const [historyMode, setHistoryMode] = useState<"sufficient" | "insufficient">("sufficient");
  const [budgetLakh, setBudgetLakh] = useState<number>(11.0);

  const budgetResult = useMemo(() => {
    const sorted = [...BUDGET_TASKS].sort((a, b) => b.priority / b.costLakh - a.priority / a.costLakh);
    const funded: typeof BUDGET_TASKS = [];
    const deferred: typeof BUDGET_TASKS = [];
    let spent = 0;
    for (const t of sorted) {
      if (spent + t.costLakh <= budgetLakh + 0.001) {
        funded.push(t);
        spent = Number((spent + t.costLakh).toFixed(1));
      } else {
        deferred.push(t);
      }
    }
    const utilPct = Math.round((spent / budgetLakh) * 100);
    const riskRemoved = funded.reduce((s, t) => s + t.priority, 0);
    return { funded, deferred, spent, remaining: Number((budgetLakh - spent).toFixed(1)), utilPct, riskRemoved };
  }, [budgetLakh]);

  return (
    <section id="solutions" className="w-full bg-[#F4F6F8] border-b border-slate-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 md:py-24 flex flex-col gap-12">
        {/* Header */}
        <motion.div
          initial={reduce ? false : { opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.4, ease: [0.25, 1, 0.5, 1] }}
          className="flex flex-wrap items-end justify-between gap-4"
        >
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2.5 mb-2">
              <span className="h-[2px] w-6 bg-[#142B43]" aria-hidden />
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#142B43]">
                Platform Capabilities &amp; Live Product Workbench
              </p>
            </div>
            <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#142B43]">
              Engineering-Grade Inspection &amp; Decision Intelligence
            </h2>
          </div>
          <span className="text-xs px-2.5 py-1 bg-white border border-slate-200 text-slate-600">
            Interactive Sample Demonstration
          </span>
        </motion.div>

        {/* Part A: Interactive 4-Capability Workbench */}
        <div className="grid grid-cols-1 lg:grid-cols-[360px_1fr] gap-6 items-stretch">
          {/* Left: Capability Selector */}
          <div className="flex flex-col gap-2.5" role="tablist" aria-label="Platform capabilities">
            {TABS.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveTab(tab.id)}
                  className={`text-left p-4 border transition-colors relative ${
                    isActive
                      ? "bg-[#142B43] text-white border-[#142B43]"
                      : "bg-white text-[#142B43] border-slate-200 hover:border-[#1B9188]"
                  }`}
                >
                  {isActive && (
                    <span className="absolute left-0 top-0 bottom-0 w-1 bg-[#1B9188]" aria-hidden />
                  )}
                  <div className="text-xs mb-1">
                    <span className={`font-bold tabular-nums ${isActive ? "text-[#5EEAD4]" : "text-[#B77B43]"}`}>
                      {tab.num}
                    </span>
                  </div>
                  <div className="text-sm font-bold">{tab.title}</div>
                  <p className={`text-xs mt-1 leading-relaxed ${isActive ? "text-slate-300" : "text-slate-600"}`}>
                    {tab.subtitle}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Right: Interactive Visual Panel */}
          <div className="bg-white border border-slate-200 p-5 sm:p-6 flex flex-col justify-between min-h-[360px]">
            <AnimatePresence mode="wait">
              {activeTab === "inspection" && (
                <motion.div
                  key="inspection"
                  initial={reduce ? false : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduce ? { opacity: 0 } : { opacity: 0, y: -6 }}
                  transition={{ duration: 0.2 }}
                  className="flex flex-col gap-4 h-full"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 text-xs">
                    <span className="font-bold text-[#142B43]">AI Infrastructure Inspection (Vision Adapter)</span>
                    <span className="text-slate-500">Click a detection box to inspect</span>
                  </div>
                  <div className="relative h-60 sm:h-68 bg-slate-900 overflow-hidden">
                    <img
                      src="/images/road-damage.jpg"
                      alt="Asphalt road surface with pothole and cracking bounding-box inspection overlay"
                      className="w-full h-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => setSelectedDefect("pothole")}
                      style={{ left: "22%", top: "34%", width: "36%", height: "34%" }}
                      className={`absolute border-2 transition-colors text-left ${
                        selectedDefect === "pothole"
                          ? "border-[#DC2626] bg-[#DC2626]/20"
                          : "border-[#DC2626]/70 bg-transparent hover:bg-[#DC2626]/10"
                      }`}
                    >
                      <span className="inline-block bg-[#DC2626] text-white text-[10px] font-semibold px-1.5 py-0.5">
                        Pothole · 91%
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedDefect("crack")}
                      style={{ left: "60%", top: "48%", width: "26%", height: "28%" }}
                      className={`absolute border-2 transition-colors text-left ${
                        selectedDefect === "crack"
                          ? "border-[#B77B43] bg-[#B77B43]/25"
                          : "border-[#B77B43]/75 bg-transparent hover:bg-[#B77B43]/15"
                      }`}
                    >
                      <span className="inline-block bg-[#B77B43] text-white text-[10px] font-semibold px-1.5 py-0.5">
                        Alligator Crack · 84%
                      </span>
                    </button>
                  </div>
                  <div className="bg-[#F4F6F8] border border-slate-200 p-3 text-xs flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <strong className="text-[#142B43]">
                        {selectedDefect === "pothole" ? "Defect #1: Deep Asphalt Pothole" : "Defect #2: Alligator Cracking"}
                      </strong>
                      <span className="text-slate-600 ml-2">
                        {selectedDefect === "pothole"
                          ? "Severity 4/5 · Confidence 91% · Full-depth hot-mix patch"
                          : "Severity 3/5 · Confidence 84% · Bitumen emulsion seal"}
                      </span>
                    </div>
                    <span className="text-[11px] text-slate-500">Demo Vision Output</span>
                  </div>
                </motion.div>
              )}

              {activeTab === "geospatial" && (
                <motion.div
                  key="geospatial"
                  initial={reduce ? false : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduce ? { opacity: 0 } : { opacity: 0, y: -6 }}
                  transition={{ duration: 0.2 }}
                  className="flex flex-col gap-4 h-full"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 text-xs">
                    <span className="font-bold text-[#142B43]">Geospatial Infrastructure Intelligence</span>
                    <span className="text-slate-500 tabular-nums">12.8732° N, 74.8481° E</span>
                  </div>
                  <div className="h-60 sm:h-68 bg-[#EDF1F5] border border-slate-200 relative overflow-hidden">
                    <svg viewBox="0 0 500 200" className="w-full h-full" aria-label="Interactive GIS hotspot map">
                      <path d="M 20 155 Q 150 105 260 110 T 480 48" stroke="#94A3B8" strokeWidth="11" fill="none" />
                      <path d="M 90 15 L 220 185" stroke="#CBD5E1" strokeWidth="6" fill="none" />
                      <path d="M 320 15 L 390 185" stroke="#CBD5E1" strokeWidth="6" fill="none" />
                      <circle cx="245" cy="110" r="36" fill="#DC2626" fillOpacity="0.12" stroke="#DC2626" strokeDasharray="4 3" />
                      <circle
                        cx="245" cy="110" r={selectedHotspot === "A" ? 10 : 7}
                        fill="#DC2626" stroke="#FFFFFF" strokeWidth="2.5"
                        className="cursor-pointer"
                        onClick={() => setSelectedHotspot("A")}
                      />
                      <circle
                        cx="135" cy="122" r={selectedHotspot === "B" ? 10 : 7}
                        fill="#142B43" stroke="#FFFFFF" strokeWidth="2.5"
                        className="cursor-pointer"
                        onClick={() => setSelectedHotspot("B")}
                      />
                      <circle
                        cx="370" cy="78" r={selectedHotspot === "C" ? 10 : 7}
                        fill="#1B9188" stroke="#FFFFFF" strokeWidth="2.5"
                        className="cursor-pointer"
                        onClick={() => setSelectedHotspot("C")}
                      />
                    </svg>
                    <div className="absolute top-3 right-3 flex gap-1.5">
                      {(["A", "B", "C"] as const).map((h) => (
                        <button
                          key={h}
                          type="button"
                          onClick={() => setSelectedHotspot(h)}
                          className={`px-2 py-1 text-[11px] font-semibold border ${
                            selectedHotspot === h
                              ? "bg-[#142B43] text-white border-[#142B43]"
                              : "bg-white text-[#142B43] border-slate-300"
                          }`}
                        >
                          Hotspot {h}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="bg-[#F4F6F8] border border-slate-200 p-3 text-xs flex justify-between">
                    <strong className="text-[#142B43]">
                      {selectedHotspot === "A"
                        ? "Hotspot A: Jyoti Arterial (3 clustered reports · 16,200 residents)"
                        : selectedHotspot === "B"
                          ? "Hotspot B: Pumpwell Flood Basin (2 drain reports · 14,800 residents)"
                          : "Hotspot C: Bejai Commercial Belt (1 crack report · 11,400 residents)"}
                    </strong>
                    <span className="text-slate-500">Snap radius: 35 m</span>
                  </div>
                </motion.div>
              )}

              {activeTab === "risk" && (
                <motion.div
                  key="risk"
                  initial={reduce ? false : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduce ? { opacity: 0 } : { opacity: 0, y: -6 }}
                  transition={{ duration: 0.2 }}
                  className="flex flex-col gap-4 h-full justify-between"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 text-xs">
                    <span className="font-bold text-[#142B43]">Infrastructure Risk Assessment</span>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => setHistoryMode("sufficient")}
                        className={`px-2 py-1 text-[11px] font-semibold border ${
                          historyMode === "sufficient" ? "bg-[#142B43] text-white border-[#142B43]" : "bg-white text-[#142B43] border-slate-300"
                        }`}
                      >
                        4 Observations (Forecast)
                      </button>
                      <button
                        type="button"
                        onClick={() => setHistoryMode("insufficient")}
                        className={`px-2 py-1 text-[11px] font-semibold border ${
                          historyMode === "insufficient" ? "bg-[#142B43] text-white border-[#142B43]" : "bg-white text-[#142B43] border-slate-300"
                        }`}
                      >
                        1 Observation (Current Only)
                      </button>
                    </div>
                  </div>

                  {historyMode === "sufficient" ? (
                    <svg viewBox="0 0 460 140" className="w-full h-48 bg-[#F4F6F8] border border-slate-200 p-2" aria-label="Condition deterioration forecast">
                      <line x1="20" y1="100" x2="440" y2="100" stroke="#DC2626" strokeDasharray="4 4" strokeWidth="1" />
                      <polyline points="30,32 140,52 250,72 340,86" fill="none" stroke="#142B43" strokeWidth="2.5" />
                      <polyline points="340,86 430,112" fill="none" stroke="#1B9188" strokeWidth="2.5" strokeDasharray="5 4" />
                      <circle cx="30" cy="32" r="4" fill="#142B43" />
                      <circle cx="140" cy="52" r="4" fill="#142B43" />
                      <circle cx="250" cy="72" r="4" fill="#142B43" />
                      <circle cx="340" cy="86" r="4" fill="#1B9188" />
                      <circle cx="430" cy="112" r="4" fill="#DC2626" />
                    </svg>
                  ) : (
                    <div className="h-48 bg-[#F4F6F8] border border-slate-200 p-5 flex flex-col justify-center">
                      <div className="text-sm font-bold text-[#142B43]">Current Risk Assessment Only (58/100 High)</div>
                      <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                        Only 1 historical observation is on file (minimum 3 required). INFRAPath withholds deterioration forecasting instead of fabricating a trend curve.
                      </p>
                    </div>
                  )}

                  <div className="bg-[#F4F6F8] border border-slate-200 p-3 text-xs flex justify-between">
                    <span className="text-[#142B43] font-medium">
                      {historyMode === "sufficient"
                        ? "Observed condition 34/100 · Projected 90-day condition: 22/100 (Critical)"
                        : "Condition 52/100 · Traffic 8,500/day · 1 past failure"}
                    </span>
                    <span className="text-slate-500">Evidence-gated</span>
                  </div>
                </motion.div>
              )}

              {activeTab === "priority" && (
                <motion.div
                  key="priority"
                  initial={reduce ? false : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduce ? { opacity: 0 } : { opacity: 0, y: -6 }}
                  transition={{ duration: 0.2 }}
                  className="flex flex-col gap-4 h-full justify-between"
                >
                  <div className="flex items-center justify-between border-b border-slate-200 pb-3 text-xs">
                    <span className="font-bold text-[#142B43]">Explainable Maintenance Prioritization</span>
                    <span className="font-bold text-[#DC2626] tabular-nums">Score: 86 / 100 (Critical)</span>
                  </div>
                  <div className="flex flex-col gap-3 text-xs">
                    {[
                      { label: "Damage Severity", val: 23, max: 25, color: "#142B43" },
                      { label: "Public Safety Risk", val: 18, max: 20, color: "#1B9188" },
                      { label: "Traffic & Usage Load", val: 14, max: 15, color: "#B77B43" },
                      { label: "Population & Citizen Evidence", val: 22, max: 30, color: "#475569" },
                      { label: "Time Since Inspection", val: 9, max: 10, color: "#64748B" },
                    ].map((row) => (
                      <div key={row.label}>
                        <div className="flex justify-between mb-1">
                          <span className="text-[#142B43] font-medium">{row.label}</span>
                          <span className="tabular-nums font-medium text-slate-600">{row.val} / {row.max}</span>
                        </div>
                        <div className="h-2 bg-slate-100 overflow-hidden">
                          <motion.div
                            initial={reduce ? false : { width: 0 }}
                            animate={{ width: `${(row.val / row.max) * 100}%` }}
                            transition={{ duration: 0.45, ease: [0.25, 1, 0.5, 1] }}
                            className="h-full"
                            style={{ background: row.color }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="bg-[#F4F6F8] border border-slate-200 p-3 text-xs text-slate-600">
                    Every priority rank includes an auditable factor breakdown—never a black-box score.
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* Part B: Capabilities 5 & 6 — Interactive Budget-Aware Optimization & Decision Intelligence */}
        <motion.div
          initial={reduce ? false : { opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.45, ease: [0.25, 1, 0.5, 1] }}
          className="bg-white border border-slate-200 p-6 sm:p-8"
        >
          <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-200">
            <div>
              <div className="text-xs font-semibold uppercase tracking-[0.12em] text-[#B77B43]">
                Capabilities 05 &amp; 06 — Interactive Decision Simulator
              </div>
              <h3 className="text-xl font-bold text-[#142B43] mt-1">
                Budget-Aware Maintenance Optimization &amp; Decision Intelligence
              </h3>
            </div>

            <div className="flex items-center gap-3 bg-[#F4F6F8] border border-slate-200 px-4 py-2.5">
              <label htmlFor="landing-budget" className="text-xs font-semibold text-[#142B43]">
                Available Budget: <span className="tabular-nums text-[#1B9188]">₹{budgetLakh.toFixed(1)} lakh</span>
              </label>
              <input
                id="landing-budget"
                type="range"
                min={5}
                max={24}
                step={0.5}
                value={budgetLakh}
                onChange={(e) => setBudgetLakh(Number(e.target.value))}
                className="w-36 accent-[#1B9188]"
              />
            </div>
          </div>

          {/* Animated KPI Counters */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 my-5">
            <div className="border border-slate-200 p-3.5 bg-[#F4F6F8]">
              <div className="text-xs text-slate-500">Tasks Funded</div>
              <div className="text-2xl font-bold text-[#142B43] mt-0.5 tabular-nums">
                {budgetResult.funded.length} <span className="text-xs font-normal text-slate-500">of {BUDGET_TASKS.length}</span>
              </div>
            </div>
            <div className="border border-slate-200 p-3.5 bg-[#F4F6F8]">
              <div className="text-xs text-slate-500">Budget Utilized</div>
              <div className="text-2xl font-bold text-[#1B9188] mt-0.5 tabular-nums">
                ₹{budgetResult.spent.toFixed(1)}L <span className="text-xs font-normal text-slate-500">({budgetResult.utilPct}%)</span>
              </div>
            </div>
            <div className="border border-slate-200 p-3.5 bg-[#F4F6F8]">
              <div className="text-xs text-slate-500">Remaining Balance</div>
              <div className="text-2xl font-bold text-[#142B43] mt-0.5 tabular-nums">
                ₹{budgetResult.remaining.toFixed(1)}L
              </div>
            </div>
            <div className="border border-slate-200 p-3.5 bg-[#F4F6F8]">
              <div className="text-xs text-slate-500">
                Network Risk Points Removed
              </div>
              <div className="text-2xl font-bold text-[#B77B43] mt-0.5">
                <AnimatedNumber value={budgetResult.riskRemoved} suffix=" pts" />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="border border-slate-200 p-4">
              <div className="font-bold text-[#142B43] mb-2">Selected for Dispatch (Highest Value / ₹)</div>
              <ul className="divide-y divide-slate-100">
                {budgetResult.funded.map((t) => (
                  <li key={t.id} className="py-2 flex items-center justify-between gap-2">
                    <span className="font-medium text-[#142B43]">
                      <span className="tabular-nums text-[#1B9188] mr-1.5">{t.id}</span>
                      {t.name}
                    </span>
                    <span className="tabular-nums text-slate-600 shrink-0">₹{t.costLakh.toFixed(1)}L · P{t.priority}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="border border-slate-200 p-4 bg-[#F4F6F8]">
              <div className="font-bold text-[#142B43] mb-2">Deferred (Exceeds Remaining Budget)</div>
              {budgetResult.deferred.length === 0 ? (
                <p className="text-slate-600 py-2">All prioritized tasks fit within the current budget.</p>
              ) : (
                <ul className="divide-y divide-slate-200">
                  {budgetResult.deferred.map((t) => (
                    <li key={t.id} className="py-2 flex items-center justify-between gap-2 text-slate-600">
                      <span>
                        <span className="tabular-nums font-semibold mr-1.5">{t.id}</span>
                        {t.name}
                      </span>
                      <span className="tabular-nums shrink-0">₹{t.costLakh.toFixed(1)}L · P{t.priority}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
