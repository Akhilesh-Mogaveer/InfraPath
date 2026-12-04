import {
  ArrowRight,
  BarChart3,
  Building2,
  Camera,
  CheckCircle2,
  Compass,
  IndianRupee,
  Layers,
  Menu,
  ShieldCheck,
  TrendingDown,
  Users,
  X,
} from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { BrandMarkDark, BrandMarkLight } from "../components/auth/AuthSplitShell";
import { useAuthStore } from "../lib/authStore";

const CAPABILITIES = [
  {
    num: "01",
    icon: Camera,
    title: "AI Infrastructure Inspection",
    points: [
      "Photograph-based pothole and crack detection",
      "Damage classification and confidence scores",
    ],
  },
  {
    num: "02",
    icon: Compass,
    title: "Geospatial Infrastructure Intelligence",
    points: [
      "GPS-based asset tracking across wards",
      "Issue clustering and infrastructure hotspots",
    ],
  },
  {
    num: "03",
    icon: TrendingDown,
    title: "Infrastructure Risk Assessment",
    points: [
      "Condition and traffic-usage risk modeling",
      "Historical maintenance and failure analysis",
    ],
  },
  {
    num: "04",
    icon: Layers,
    title: "Explainable Maintenance Prioritization",
    points: [
      "Public safety and severity-based ranking",
      "Transparent, auditable priority explanations",
    ],
  },
  {
    num: "05",
    icon: IndianRupee,
    title: "Budget-Aware Maintenance Optimization",
    points: [
      "Real municipal cost and crew constraints",
      "Optimized maintenance recommendations",
    ],
  },
  {
    num: "06",
    icon: BarChart3,
    title: "Decision Intelligence",
    points: [
      "Network-wide infrastructure analytics",
      "Risk, budget, and SLA accountability insights",
    ],
  },
];

const WORKFLOW = [
  { num: "01", title: "Report", desc: "Citizens submit GPS-pinned issues with photographic evidence." },
  { num: "02", title: "Inspect", desc: "AI vision & engineers classify road, drain, and lighting defects." },
  { num: "03", title: "Assess Risk", desc: "Condition, traffic load, and history determine failure risk." },
  { num: "04", title: "Prioritize", desc: "Multi-factor scoring ranks repairs by safety and impact." },
  { num: "05", title: "Optimize Budget", desc: "Authorities select the highest-value repairs within budget." },
  { num: "06", title: "Resolve", desc: "Crews complete work and upload after-repair photo proof." },
];

export function LandingPage() {
  const user = useAuthStore((s) => s.user);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const portalPath = user ? (user.role === "citizen" ? "/citizen" : "/decision") : null;

  return (
    <div
      className="min-h-screen bg-[#F5F7FA] text-[#1E293B] flex flex-col overflow-x-hidden"
      style={{ fontFamily: "'Inter', system-ui, sans-serif" }}
    >
      {/* A. Sticky Enterprise Navigation Bar */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-2.5 font-semibold text-lg tracking-tight text-[#10243A]">
            <BrandMarkDark size={24} />
            <span>INFRAPath</span>
          </Link>

          <nav aria-label="Primary navigation" className="hidden lg:flex items-center gap-7 text-sm font-medium text-[#64748B]">
            <a href="#home" className="hover:text-[#10243A] transition-colors">Home</a>
            <a href="#platform" className="hover:text-[#10243A] transition-colors">Platform</a>
            <a href="#solutions" className="hover:text-[#10243A] transition-colors">Solutions</a>
            <a href="#how-it-works" className="hover:text-[#10243A] transition-colors">How It Works</a>
            <a href="#about" className="hover:text-[#10243A] transition-colors">About</a>
            <a href="#contact" className="hover:text-[#10243A] transition-colors">Contact</a>
          </nav>

          <div className="hidden lg:flex items-center gap-3">
            {portalPath ? (
              <Link
                to={portalPath}
                className="px-4 py-2 rounded-sm bg-[#10243A] text-white text-sm font-medium hover:bg-[#1769AA] transition-colors"
              >
                Open {user?.role === "citizen" ? "Citizen Portal" : "Authority Portal"}
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="px-4 py-2 rounded-sm text-sm font-medium text-[#10243A] hover:bg-slate-100 transition-colors"
                >
                  Sign In
                </Link>
                <Link
                  to="/register"
                  className="px-4 py-2 rounded-sm bg-[#1769AA] text-white text-sm font-medium hover:bg-[#10243A] transition-colors"
                >
                  Get Started
                </Link>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
            className="lg:hidden p-2 rounded-sm text-[#10243A] hover:bg-slate-100"
          >
            {mobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="lg:hidden bg-white border-t border-slate-200 px-4 py-4 flex flex-col gap-3 text-sm">
            <a href="#home" onClick={() => setMobileMenuOpen(false)} className="py-1.5 font-medium text-[#1E293B]">Home</a>
            <a href="#platform" onClick={() => setMobileMenuOpen(false)} className="py-1.5 font-medium text-[#1E293B]">Platform</a>
            <a href="#solutions" onClick={() => setMobileMenuOpen(false)} className="py-1.5 font-medium text-[#1E293B]">Solutions</a>
            <a href="#how-it-works" onClick={() => setMobileMenuOpen(false)} className="py-1.5 font-medium text-[#1E293B]">How It Works</a>
            <a href="#about" onClick={() => setMobileMenuOpen(false)} className="py-1.5 font-medium text-[#1E293B]">About</a>
            <a href="#contact" onClick={() => setMobileMenuOpen(false)} className="py-1.5 font-medium text-[#1E293B]">Contact</a>
            <div className="pt-3 border-t border-slate-200 flex flex-col gap-2">
              <Link
                to="/login"
                onClick={() => setMobileMenuOpen(false)}
                className="w-full text-center py-2 rounded-sm border border-slate-300 font-medium text-[#10243A]"
              >
                Sign In
              </Link>
              <Link
                to="/register"
                onClick={() => setMobileMenuOpen(false)}
                className="w-full text-center py-2 rounded-sm bg-[#1769AA] text-white font-medium"
              >
                Get Started
              </Link>
            </div>
          </div>
        )}
      </header>

      <main className="flex-1">
        {/* B. Full-Width Enterprise Hero Section */}
        <section id="home" className="relative bg-[#10243A] text-white overflow-hidden">
          <img
            src="/images/hero-highway.jpg"
            alt="Aerial view of modern multi-lane highway interchange and urban road network"
            className="absolute inset-0 w-full h-full object-cover"
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                "linear-gradient(90deg, rgba(16, 36, 58, 0.94) 0%, rgba(16, 36, 58, 0.84) 55%, rgba(16, 36, 58, 0.65) 100%)",
            }}
          />

          <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 md:py-24 lg:py-28">
            <div className="grid grid-cols-1 lg:grid-cols-[1.25fr_0.75fr] gap-10 items-end">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#5EEAD4] mb-4">
                  Intelligent Infrastructure Management Platform
                </p>
                <h1 className="text-3xl sm:text-5xl font-semibold tracking-tight leading-[1.1] text-white max-w-2xl">
                  Building Safer Infrastructure Through Intelligence.
                </h1>
                <p className="text-base sm:text-lg text-slate-200 mt-5 max-w-2xl leading-relaxed">
                  Transforming infrastructure inspection, risk assessment and maintenance planning through intelligent technology and evidence-driven decisions.
                </p>

                <div className="flex flex-wrap gap-3.5 mt-8">
                  <a
                    href="#platform"
                    className="inline-flex items-center gap-2 px-5 py-3 rounded-sm bg-[#1769AA] text-white text-sm font-medium hover:bg-[#168C83] transition-colors"
                  >
                    Explore the Platform
                    <ArrowRight size={16} />
                  </a>
                  <Link
                    to="/register"
                    className="inline-flex items-center gap-2 px-5 py-3 rounded-sm bg-white text-[#10243A] text-sm font-medium hover:bg-slate-100 transition-colors"
                  >
                    Get Started
                  </Link>
                </div>
              </div>

              {/* Subtle Infrastructure Intelligence Panel */}
              <div className="bg-[#10243A]/90 border border-white/15 rounded-sm p-5">
                <div className="flex items-center justify-between border-b border-white/15 pb-3 mb-4">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                    Infrastructure Intelligence
                  </span>
                  <span className="text-[11px] px-2 py-0.5 rounded-sm bg-white/10 text-slate-300">
                    Sample Data
                  </span>
                </div>
                <dl className="grid grid-cols-3 gap-4">
                  <div>
                    <dt className="text-[11px] text-slate-300">Assets Monitored</dt>
                    <dd className="text-2xl font-semibold text-white mt-0.5 tabular-nums">1,248</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-slate-300">Issues Identified</dt>
                    <dd className="text-2xl font-semibold text-[#5EEAD4] mt-0.5 tabular-nums">318</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-slate-300">Tasks Prioritized</dt>
                    <dd className="text-2xl font-semibold text-white mt-0.5 tabular-nums">84</dd>
                  </div>
                </dl>
              </div>
            </div>
          </div>
        </section>

        {/* C. Trust and Purpose Section */}
        <section id="about" className="bg-white border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 md:py-20 grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#168C83]">
                Public Infrastructure Stewardship
              </p>
              <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#10243A] mt-2 leading-tight">
                Better Infrastructure Decisions. Stronger Communities.
              </h2>
              <p className="text-sm sm:text-base text-[#64748B] mt-4 leading-relaxed">
                Municipalities manage thousands of road segments, culverts, bridges, and lighting corridors under tight budgets. Without unified visibility, urgent structural risks compete with duplicate tickets and unverified reports.
              </p>
              <p className="text-sm sm:text-base text-[#64748B] mt-3 leading-relaxed">
                INFRAPath equips engineering authorities to detect physical damage early, quantify public safety exposure, and defend every maintenance rupee with transparent, auditable evidence.
              </p>

              <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm text-[#1E293B]">
                <div className="flex items-start gap-2">
                  <CheckCircle2 size={16} className="text-[#168C83] shrink-0 mt-0.5" />
                  <span>Consolidates duplicate citizen reports onto real assets</span>
                </div>
                <div className="flex items-start gap-2">
                  <CheckCircle2 size={16} className="text-[#168C83] shrink-0 mt-0.5" />
                  <span>Surfaces under-reported, high-consequence corridors</span>
                </div>
              </div>
            </div>

            <div className="border border-slate-200 rounded-sm overflow-hidden bg-[#F5F7FA]">
              <img
                src="/images/hero-highway.jpg"
                alt="Engineers and municipal planners monitoring arterial road corridors"
                className="w-full h-72 sm:h-80 object-cover"
              />
              <div className="px-4 py-3 bg-white border-t border-slate-200 flex items-center justify-between text-xs text-[#64748B]">
                <span>Corridor-level asset telemetry &amp; inspection records</span>
                <span className="font-medium text-[#10243A]">ISO-aligned risk scoring</span>
              </div>
            </div>
          </div>
        </section>

        {/* D. Platform Capabilities Section (6 Capabilities in Structured Grid) */}
        <section id="platform" className="bg-[#F5F7FA] border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 md:py-20">
            <div className="max-w-2xl mb-10">
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#1769AA]">
                Platform Architecture
              </p>
              <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#10243A] mt-2">
                Six Integrated Intelligence Modules
              </h2>
              <p className="text-sm sm:text-base text-[#64748B] mt-2">
                Purpose-built software modules connecting field inspection, spatial risk, and municipal capital planning.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 border-t border-l border-slate-200 bg-white">
              {CAPABILITIES.map((cap) => {
                const Icon = cap.icon;
                return (
                  <article
                    key={cap.num}
                    className="p-6 sm:p-7 border-r border-b border-slate-200 flex flex-col justify-between hover:bg-[#F5F7FA]/60 transition-colors"
                  >
                    <div>
                      <div className="flex items-center justify-between mb-4">
                        <span className="text-xs font-semibold text-[#1769AA] tabular-nums">{cap.num}</span>
                        <Icon size={18} className="text-[#10243A]" />
                      </div>
                      <h3 className="text-base font-semibold text-[#10243A]">{cap.title}</h3>
                      <ul className="mt-3 flex flex-col gap-1.5 text-xs text-[#64748B]">
                        {cap.points.map((pt) => (
                          <li key={pt} className="flex items-start gap-2">
                            <span className="mt-1.5 size-1 rounded-full bg-[#168C83] shrink-0" />
                            <span>{pt}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* E. How It Works (Horizontal 6-Step Workflow) */}
        <section id="how-it-works" className="bg-white border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 md:py-20">
            <div className="max-w-2xl mb-10">
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#168C83]">
                Operational Workflow
              </p>
              <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#10243A] mt-2">
                From Field Observation to Verified Resolution
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4">
              {WORKFLOW.map((step) => (
                <div
                  key={step.num}
                  className="border border-slate-200 rounded-sm p-4 bg-[#F5F7FA] flex flex-col"
                >
                  <span className="text-xs font-semibold text-[#1769AA] tabular-nums">
                    {step.num} — {step.title}
                  </span>
                  <p className="text-xs text-[#64748B] mt-2 leading-relaxed">{step.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* F. Visual AI Showcase (Engineering Software Interfaces) */}
        <section id="solutions" className="bg-[#F5F7FA] border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 md:py-20">
            <div className="flex flex-wrap items-end justify-between gap-4 mb-10">
              <div className="max-w-2xl">
                <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#1769AA]">
                  Technical Showcase
                </p>
                <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#10243A] mt-2">
                  Engineering-Grade Inspection &amp; Decision Visuals
                </h2>
              </div>
              <span className="text-xs px-2.5 py-1 rounded-sm bg-white border border-slate-200 text-[#64748B]">
                Representative Software Previews (Sample Data)
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* 1. Road Damage Detection with Bounding Boxes */}
              <div className="bg-white border border-slate-200 rounded-sm overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#10243A]">Road Damage Detection (Vision Adapter)</span>
                  <span className="text-[#64748B]">2 defects · 91% mean conf.</span>
                </div>
                <div className="relative h-56 bg-slate-900">
                  <img
                    src="/images/road-damage.jpg"
                    alt="Asphalt road surface with pothole and cracking bounding-box inspection overlay"
                    className="w-full h-full object-cover"
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).src = "/images/hero-highway.jpg";
                    }}
                  />
                  {/* Bounding box 1 */}
                  <div
                    className="absolute border-2 border-[#DC2626] bg-[#DC2626]/10"
                    style={{ left: "22%", top: "34%", width: "36%", height: "34%" }}
                  >
                    <span className="inline-block bg-[#DC2626] text-white text-[10px] font-semibold px-1.5 py-0.5">
                      Pothole · 91%
                    </span>
                  </div>
                  {/* Bounding box 2 */}
                  <div
                    className="absolute border-2 border-[#D97706] bg-[#D97706]/10"
                    style={{ left: "60%", top: "48%", width: "26%", height: "28%" }}
                  >
                    <span className="inline-block bg-[#D97706] text-white text-[10px] font-semibold px-1.5 py-0.5">
                      Crack · 84%
                    </span>
                  </div>
                </div>
              </div>

              {/* 2. Geospatial Infrastructure Map Visualization */}
              <div className="bg-white border border-slate-200 rounded-sm overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#10243A]">Geospatial Corridor &amp; Hotspot Map</span>
                  <span className="text-[#64748B]">12.8732° N, 74.8481° E</span>
                </div>
                <div className="h-56 p-4 bg-[#F5F7FA] relative flex flex-col justify-between">
                  <svg viewBox="0 0 500 180" className="w-full h-full" aria-label="GIS arterial corridor map with issue markers">
                    <rect width="500" height="180" fill="#EFF3F8" />
                    <path d="M 20 140 Q 150 95 260 100 T 480 45" stroke="#94A3B8" strokeWidth="10" fill="none" />
                    <path d="M 90 15 L 220 165" stroke="#CBD5E1" strokeWidth="6" fill="none" />
                    <path d="M 310 20 L 380 170" stroke="#CBD5E1" strokeWidth="6" fill="none" />
                    {/* Hotspot ring */}
                    <circle cx="245" cy="100" r="34" fill="#DC2626" fillOpacity="0.12" stroke="#DC2626" strokeDasharray="4 3" />
                    <circle cx="245" cy="100" r="7" fill="#DC2626" stroke="#FFFFFF" strokeWidth="2" />
                    <circle cx="135" cy="112" r="6" fill="#1769AA" stroke="#FFFFFF" strokeWidth="2" />
                    <circle cx="370" cy="72" r="6" fill="#168C83" stroke="#FFFFFF" strokeWidth="2" />
                  </svg>
                  <div className="flex items-center justify-between text-[11px] text-[#64748B] pt-2">
                    <span>Hotspot A: 3 clustered reports</span>
                    <span>Snap radius: 35 m</span>
                  </div>
                </div>
              </div>

              {/* 3. Maintenance Priority Chart */}
              <div className="bg-white border border-slate-200 rounded-sm p-5">
                <div className="flex items-center justify-between border-b border-slate-200 pb-3 mb-4 text-xs">
                  <span className="font-semibold text-[#10243A]">Explainable Maintenance Priority Breakdown</span>
                  <span className="font-semibold text-[#1769AA] tabular-nums">Score: 86 / 100 (Critical)</span>
                </div>
                <div className="flex flex-col gap-3 text-xs">
                  {[
                    { label: "Damage Severity", val: 23, max: 25, color: "#10243A" },
                    { label: "Public Safety Risk", val: 18, max: 20, color: "#1769AA" },
                    { label: "Traffic & Usage Load", val: 14, max: 15, color: "#168C83" },
                    { label: "Population & Citizen Evidence", val: 22, max: 30, color: "#475569" },
                    { label: "Time Since Inspection", val: 9, max: 10, color: "#64748B" },
                  ].map((row) => (
                    <div key={row.label}>
                      <div className="flex justify-between mb-1">
                        <span className="text-[#1E293B]">{row.label}</span>
                        <span className="tabular-nums font-medium text-[#64748B]">{row.val} / {row.max}</span>
                      </div>
                      <div className="h-2 bg-slate-100 rounded-sm overflow-hidden">
                        <div
                          className="h-full"
                          style={{ width: `${(row.val / row.max) * 100}%`, background: row.color }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* 4. Risk Assessment & Deterioration Visualization */}
              <div className="bg-white border border-slate-200 rounded-sm p-5">
                <div className="flex items-center justify-between border-b border-slate-200 pb-3 mb-4 text-xs">
                  <span className="font-semibold text-[#10243A]">Condition Trajectory &amp; Risk Threshold</span>
                  <span className="text-[#64748B]">4 historical observations</span>
                </div>
                <div className="h-40 flex flex-col justify-between">
                  <svg viewBox="0 0 460 120" className="w-full h-32" aria-label="Condition deterioration chart">
                    <line x1="20" y1="85" x2="440" y2="85" stroke="#DC2626" strokeDasharray="4 4" strokeWidth="1" />
                    <polyline
                      points="30,30 140,48 250,65 340,78"
                      fill="none"
                      stroke="#10243A"
                      strokeWidth="2.5"
                    />
                    <polyline
                      points="340,78 430,96"
                      fill="none"
                      stroke="#1769AA"
                      strokeWidth="2.5"
                      strokeDasharray="5 4"
                    />
                    <circle cx="30" cy="30" r="4" fill="#10243A" />
                    <circle cx="140" cy="48" r="4" fill="#10243A" />
                    <circle cx="250" cy="65" r="4" fill="#10243A" />
                    <circle cx="340" cy="78" r="4" fill="#1769AA" />
                    <circle cx="430" cy="96" r="4" fill="#DC2626" />
                  </svg>
                  <div className="flex justify-between text-[11px] text-[#64748B] border-t border-slate-100 pt-2">
                    <span>Observed condition (solid)</span>
                    <span>90-day forecast (dashed)</span>
                    <span className="text-[#DC2626]">Critical threshold</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* G. Community Impact & Dual Portal Entry Section */}
        <section className="bg-[#10243A] text-white">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 md:py-20">
            <div className="max-w-2xl mb-10">
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#5EEAD4]">
                Unified Accountability
              </p>
              <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-white mt-2">
                Technology That Makes Infrastructure More Accountable.
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="bg-white/5 border border-white/15 rounded-sm p-6 sm:p-8 flex flex-col justify-between">
                <div>
                  <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#5EEAD4]">
                    <Users size={15} /> For Citizens
                  </div>
                  <h3 className="text-xl font-semibold text-white mt-2">
                    Report infrastructure issues and track their resolution.
                  </h3>
                  <p className="text-sm text-slate-300 mt-2.5 leading-relaxed">
                    Submit geotagged road, drainage, water, or streetlight complaints, see how your report strengthens asset priority, and verify before/after repair photographs.
                  </p>
                </div>
                <div className="mt-6">
                  <Link
                    to="/login"
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-sm bg-[#168C83] text-white text-sm font-medium hover:bg-[#1769AA] transition-colors"
                  >
                    Citizen Access <ArrowRight size={15} />
                  </Link>
                </div>
              </div>

              <div className="bg-white/5 border border-white/15 rounded-sm p-6 sm:p-8 flex flex-col justify-between">
                <div>
                  <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#93C5FD]">
                    <Building2 size={15} /> For Government Authorities
                  </div>
                  <h3 className="text-xl font-semibold text-white mt-2">
                    Inspect, assess, prioritize and optimize infrastructure maintenance.
                  </h3>
                  <p className="text-sm text-slate-300 mt-2.5 leading-relaxed">
                    Manage field inspections, monitor SLA escalations, run budget-aware maintenance optimization, and publish transparent resolution histories.
                  </p>
                </div>
                <div className="mt-6">
                  <Link
                    to="/authority-login"
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-sm bg-white text-[#10243A] text-sm font-medium hover:bg-slate-100 transition-colors"
                  >
                    Authority Access <ShieldCheck size={15} />
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* H. Professional Company-Style Footer */}
      <footer id="contact" className="bg-[#0B1929] text-slate-300 border-t border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 text-xs">
          <div>
            <div className="flex items-center gap-2 font-semibold text-base text-white">
              <BrandMarkLight size={22} />
              <span>INFRAPath</span>
            </div>
            <p className="mt-3 text-slate-400 leading-relaxed">
              Intelligent infrastructure inspection, risk assessment, and maintenance decision platform for accountable civic engineering.
            </p>
          </div>

          <div>
            <h3 className="text-white font-semibold uppercase tracking-wider mb-3">Platform</h3>
            <ul className="flex flex-col gap-2 text-slate-400">
              <li><a href="#platform" className="hover:text-white">Capabilities</a></li>
              <li><a href="#solutions" className="hover:text-white">Visual AI Showcase</a></li>
              <li><a href="#how-it-works" className="hover:text-white">Workflow</a></li>
              <li><a href="#about" className="hover:text-white">About INFRAPath</a></li>
            </ul>
          </div>

          <div>
            <h3 className="text-white font-semibold uppercase tracking-wider mb-3">Portals</h3>
            <ul className="flex flex-col gap-2 text-slate-400">
              <li><Link to="/login" className="hover:text-white">Citizen Sign In</Link></li>
              <li><Link to="/register" className="hover:text-white">Citizen Registration</Link></li>
              <li><Link to="/authority-login" className="hover:text-white">Government Authority Login</Link></li>
              <li><Link to="/forgot-password" className="hover:text-white">Password Recovery</Link></li>
            </ul>
          </div>

          <div>
            <h3 className="text-white font-semibold uppercase tracking-wider mb-3">Contact</h3>
            <p className="text-slate-400 leading-relaxed">
              Municipal &amp; Pilot Deployment Inquiries: use the Citizen or Authority portal demonstration credentials to explore the live workflow.
            </p>
          </div>
        </div>

        <div className="border-t border-white/10 py-4 px-4 sm:px-6 lg:px-8 text-xs text-slate-400">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
            <span>© {new Date().getFullYear()} INFRAPath Platform. All rights reserved.</span>
            <span>Enterprise Civic Infrastructure &amp; Decision Intelligence</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
