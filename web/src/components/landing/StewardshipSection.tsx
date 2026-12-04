import { motion, useInView, useReducedMotion } from "framer-motion";
import { CheckCircle2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";

interface ExplorerAsset {
  id: string;
  name: string;
  infraType: string;
  detectedIssue: string;
  conditionStatus: string;
  riskScore: number;
  lastInspectionStatus: string;
  x: number;
  y: number;
  color: string;
  ringColor: string;
}

const EXPLORER_ASSETS: ExplorerAsset[] = [
  {
    id: "Bridge B-12",
    name: "Central Interchange Overpass",
    infraType: "Prestressed Concrete Bridge",
    detectedIssue: "Expansion joint wear & minor deck spalling",
    conditionStatus: "Good (82/100)",
    riskScore: 44,
    lastInspectionStatus: "Field verified 14 days ago",
    x: 26,
    y: 42,
    color: "#1B9188",
    ringColor: "rgba(27, 145, 136, 0.35)",
  },
  {
    id: "Corridor A-14",
    name: "Mainline Arterial Highway",
    infraType: "Multi-Lane Asphalt Corridor",
    detectedIssue: "14 duplicate surface-wear reports consolidated",
    conditionStatus: "Fair (58/100)",
    riskScore: 71,
    lastInspectionStatus: "Surveyed 6 days ago",
    x: 52,
    y: 56,
    color: "#142B43",
    ringColor: "rgba(20, 43, 67, 0.35)",
  },
  {
    id: "Ramp R-04",
    name: "Eastbound Exit Ramp",
    infraType: "Interchange Slip Ramp",
    detectedIssue: "Longitudinal surface crack & edge raveling",
    conditionStatus: "Poor (36/100)",
    riskScore: 88,
    lastInspectionStatus: "Flagged for priority repair",
    x: 74,
    y: 34,
    color: "#B77B43",
    ringColor: "rgba(183, 123, 67, 0.4)",
  },
  {
    id: "Road Segment C-09",
    name: "Service Collector Approach",
    infraType: "Urban Collector Road",
    detectedIssue: "Localized pothole near drainage grate",
    conditionStatus: "Fair (61/100)",
    riskScore: 64,
    lastInspectionStatus: "Scheduled for crew inspection",
    x: 40,
    y: 72,
    color: "#1B9188",
    ringColor: "rgba(27, 145, 136, 0.35)",
  },
];

const EASE = [0.22, 1, 0.36, 1] as const;

function textVariants(enterDelay: number, exitDelay: number) {
  return {
    enterFrom: { opacity: 0, y: -45, rotateX: -8, filter: "blur(0px)" },
    visible: {
      opacity: 1,
      y: 0,
      rotateX: 0,
      filter: "blur(0px)",
      transition: { duration: 0.78, delay: enterDelay, ease: EASE },
    },
    dropout: {
      opacity: 0,
      y: -30,
      rotateX: 0,
      filter: "blur(3px)",
      transition: { duration: 0.45, delay: exitDelay, ease: EASE },
    },
  };
}

export function StewardshipSection() {
  const reduce = useReducedMotion();
  const [selectedId, setSelectedId] = useState<string>(EXPLORER_ASSETS[2].id);
  const selected = EXPLORER_ASSETS.find((a) => a.id === selectedId) ?? EXPLORER_ASSETS[0];
  const textRef = useRef<HTMLDivElement>(null);
  const inView = useInView(textRef, { amount: 0.18 });
  const [hasEntered, setHasEntered] = useState(false);

  useEffect(() => {
    if (inView) setHasEntered(true);
  }, [inView]);

  const animState = reduce ? "visible" : inView ? "visible" : hasEntered ? "dropout" : "enterFrom";

  return (
    <section
      id="about"
      className="w-full bg-white border-b border-slate-200 overflow-hidden"
      style={{ fontFamily: "'Manrope', 'Plus Jakarta Sans', system-ui, sans-serif" }}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 md:py-24 grid grid-cols-1 lg:grid-cols-[0.95fr_1.05fr] gap-12 lg:gap-14 items-center">
        {/* Left Column — Drop-In & Drop-Out Text Animations */}
        <div ref={textRef} style={{ perspective: "800px" }}>
          <motion.div
            initial={false}
            animate={animState}
            variants={textVariants(0, 0)}
            className="inline-flex items-center gap-2.5 mb-3.5 origin-top"
          >
            <span className="h-[2px] w-6 bg-[#1B9188]" aria-hidden />
            <p className="text-xs font-bold uppercase tracking-[0.15em] text-[#1B9188]">
              PUBLIC INFRASTRUCTURE STEWARDSHIP
            </p>
          </motion.div>

          <h2 className="text-3xl sm:text-4xl lg:text-[46px] font-extrabold tracking-[-0.025em] text-[#142B43] leading-[1.1]">
            <motion.span
              initial={false}
              animate={animState}
              variants={textVariants(0.12, 0.04)}
              className="block origin-top"
            >
              Better Infrastructure Decisions.
            </motion.span>
            <motion.span
              initial={false}
              animate={animState}
              variants={textVariants(0.25, 0.08)}
              className="block origin-top"
            >
              Stronger Communities.
            </motion.span>
          </h2>

          <motion.p
            initial={false}
            animate={animState}
            variants={textVariants(0.4, 0.12)}
            className="text-base lg:text-[18px] font-normal text-slate-600 mt-5 leading-[1.65] origin-top"
          >
            INFRAPath helps municipalities detect infrastructure damage, assess risks, and prioritize repairs using intelligent, evidence-driven insights.
          </motion.p>

          <motion.p
            initial={false}
            animate={animState}
            variants={textVariants(0.52, 0.16)}
            className="text-base lg:text-[18px] font-normal text-slate-600 mt-3.5 leading-[1.65] origin-top"
          >
            From citizen reports to verified maintenance decisions — manage infrastructure with clarity and confidence.
          </motion.p>

          <div className="mt-7 grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm text-[#142B43]">
            <motion.div
              initial={false}
              animate={animState}
              variants={textVariants(0.7, 0.2)}
              className="flex items-start gap-2.5 border border-slate-200 border-l-2 border-l-[#1B9188] p-3 rounded-sm bg-[#F4F6F8]/50 origin-top"
            >
              <motion.span
                initial={false}
                animate={animState}
                variants={{
                  enterFrom: { scale: 0.65, opacity: 0 },
                  visible: { scale: 1, opacity: 1, transition: { duration: 0.5, delay: 0.75, ease: EASE } },
                  dropout: { scale: 0.85, opacity: 0, transition: { duration: 0.35, delay: 0.2, ease: EASE } },
                }}
                className="shrink-0 mt-0.5 text-[#1B9188]"
              >
                <CheckCircle2 size={17} />
              </motion.span>
              <span className="font-medium leading-snug">
                Consolidates duplicate reports into real infrastructure assets.
              </span>
            </motion.div>

            <motion.div
              initial={false}
              animate={animState}
              variants={textVariants(0.85, 0.24)}
              className="flex items-start gap-2.5 border border-slate-200 border-l-2 border-l-[#B77B43] p-3 rounded-sm bg-[#F4F6F8]/50 origin-top"
            >
              <motion.span
                initial={false}
                animate={animState}
                variants={{
                  enterFrom: { scale: 0.65, opacity: 0 },
                  visible: { scale: 1, opacity: 1, transition: { duration: 0.5, delay: 0.9, ease: EASE } },
                  dropout: { scale: 0.85, opacity: 0, transition: { duration: 0.35, delay: 0.24, ease: EASE } },
                }}
                className="shrink-0 mt-0.5 text-[#B77B43]"
              >
                <CheckCircle2 size={17} />
              </motion.span>
              <span className="font-medium leading-snug">
                Identifies critical risks and prioritizes essential repairs.
              </span>
            </motion.div>
          </div>
        </div>

        {/* Right Column — Infrastructure Intelligence Explorer */}
        <div className="relative pl-4 pb-4 sm:pl-6 sm:pb-6">
          <div
            className="absolute left-0 bottom-0 right-6 top-6 border border-[#B77B43]/45 bg-[#F4F6F8] pointer-events-none"
            aria-hidden
          />

          <div className="relative border border-slate-200 bg-white">
            {/* Explorer Header Strip */}
            <div className="px-4 py-2.5 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-[#142B43] tracking-tight">
                Infrastructure Intelligence Explorer
              </span>
              <span className="text-[11px] text-slate-500">
                Sample Data · Click a marker to inspect
              </span>
            </div>

            {/* Interactive Highway Visualization */}
            <div className="relative h-72 sm:h-84 overflow-hidden bg-[#142B43]">
              <img
                src="/images/hero-highway.jpg"
                alt="Aerial view of modern highway infrastructure corridor"
                className="w-full h-full object-cover"
              />

              {/* Thin Connecting Route Line */}
              <svg
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                className="absolute inset-0 w-full h-full pointer-events-none"
                aria-hidden
              >
                <motion.path
                  d="M 26 42 L 52 56 L 74 34 M 52 56 L 40 72"
                  fill="none"
                  stroke="#FFFFFF"
                  strokeOpacity="0.65"
                  strokeWidth="0.45"
                  strokeDasharray="1.5 1.2"
                  initial={reduce ? false : { pathLength: 0 }}
                  whileInView={{ pathLength: 1 }}
                  viewport={{ once: true, amount: 0.25 }}
                  transition={{ duration: 0.9, ease: "easeOut" }}
                />
              </svg>

              {/* 4 Clickable Infrastructure Asset Markers */}
              {EXPLORER_ASSETS.map((asset, idx) => {
                const isSelected = asset.id === selected.id;
                return (
                  <button
                    key={asset.id}
                    type="button"
                    onClick={() => setSelectedId(asset.id)}
                    style={{ left: `${asset.x}%`, top: `${asset.y}%` }}
                    aria-pressed={isSelected}
                    aria-label={`${asset.id}: ${asset.name}`}
                    className={`absolute -translate-x-1/2 -translate-y-1/2 flex items-center gap-1.5 px-2 py-1 rounded-sm border text-[11px] font-semibold transition-all duration-150 ${
                      isSelected
                        ? "bg-[#142B43] text-white border-white z-30 scale-105"
                        : "bg-white/95 text-[#142B43] border-slate-300 hover:border-[#142B43] hover:scale-105 z-20"
                    }`}
                  >
                    <span className="relative flex size-3 items-center justify-center shrink-0">
                      {!reduce && (
                        <motion.span
                          aria-hidden
                          animate={{ scale: [1, 1.9], opacity: [0.65, 0] }}
                          transition={{
                            duration: 2.4,
                            repeat: Infinity,
                            ease: "easeOut",
                            delay: idx * 0.35,
                          }}
                          style={{ backgroundColor: asset.ringColor }}
                          className="absolute inset-0 rounded-full"
                        />
                      )}
                      <span
                        style={{ backgroundColor: asset.color }}
                        className="relative size-2 rounded-full"
                      />
                    </span>
                    <span className="whitespace-nowrap">{asset.id}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
