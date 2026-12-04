import { motion, useReducedMotion, useScroll, useTransform } from "framer-motion";
import {
  ArrowRight,
  Building2,
  Menu,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { BrandMarkLight } from "../components/auth/AuthSplitShell";
import { CapabilityShowcase } from "../components/landing/CapabilityShowcase";
import { StewardshipSection } from "../components/landing/StewardshipSection";
import { useAuthStore } from "../lib/authStore";

function HexOutline({ className = "", stroke = "#1B9188" }: { className?: string; stroke?: string }) {
  return (
    <svg viewBox="0 0 100 88" fill="none" className={className} aria-hidden>
      <polygon
        points="25,2 75,2 98,44 75,86 25,86 2,44"
        stroke={stroke}
        strokeWidth="1.5"
      />
    </svg>
  );
}

export function LandingPage() {
  const user = useAuthStore((s) => s.user);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const reduce = useReducedMotion();
  const { scrollY } = useScroll();
  const bgY = useTransform(scrollY, [0, 700], [0, 64]);

  const portalPath = user ? (user.role === "citizen" ? "/citizen" : "/decision") : null;

  return (
    <div
      className="w-full max-w-none m-0 min-h-screen bg-[#FFFFFF] text-[#142B43] flex flex-col overflow-x-hidden"
      style={{ fontFamily: "'Inter', system-ui, sans-serif" }}
    >
      {/* A. Sticky White Navigation Bar */}
      <header className="w-full sticky top-0 z-40 bg-white border-b border-slate-200">
        <div className="w-full max-w-[1600px] mx-auto px-[5%] xl:px-[6%] h-[88px] flex items-center justify-between gap-6">
          <Link to="/" className="flex items-center shrink-0 w-[230px] sm:w-[260px] h-[68px] overflow-hidden">
            <img
              src="/images/infrapath-logo.jpg"
              alt="INFRAPath — Intelligent Infrastructure Prioritization & Planning"
              className="w-full h-full object-contain scale-[1.65] origin-center"
            />
          </Link>

          <nav aria-label="Primary navigation" className="hidden lg:flex items-center gap-6 xl:gap-9 text-[17px] xl:text-[18px] font-medium text-[#142B43] whitespace-nowrap">
            <a href="#home" className="hover:text-[#1B9188] transition-colors">Home</a>
            <a href="#solutions" className="hover:text-[#1B9188] transition-colors">Platform</a>
            <a href="#solutions" className="hover:text-[#1B9188] transition-colors">Solutions</a>
            <a href="#impact" className="hover:text-[#1B9188] transition-colors">How It Works</a>
            <a href="#about" className="hover:text-[#1B9188] transition-colors">About</a>
            <a href="#contact" className="hover:text-[#1B9188] transition-colors">Contact</a>
          </nav>

          <div className="hidden lg:flex items-center shrink-0">
            <Link
              to={portalPath ?? "/authority-login"}
              className="min-w-[210px] h-[50px] px-6 inline-flex items-center justify-center rounded-[6px] bg-[#142B43] text-white text-[16px] font-semibold hover:bg-[#1B9188] transition-colors whitespace-nowrap"
            >
              {user?.role === "citizen" ? "Open Citizen Portal" : "Open Authority Portal"}
            </Link>
          </div>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
            className="lg:hidden p-2.5 rounded-[6px] text-[#142B43] hover:bg-[#F4F6F8]"
          >
            {mobileMenuOpen ? <X size={24} /> : <Menu size={24} />}
          </button>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="lg:hidden bg-white border-t border-slate-200 px-4 py-4 flex flex-col gap-3 text-sm">
            <a href="#home" onClick={() => setMobileMenuOpen(false)} className="py-1.5 font-medium text-[#142B43]">Home</a>
            <a href="#solutions" onClick={() => setMobileMenuOpen(false)} className="py-1.5 font-medium text-[#142B43]">Platform</a>
            <a href="#solutions" onClick={() => setMobileMenuOpen(false)} className="py-1.5 font-medium text-[#142B43]">Solutions</a>
            <a href="#impact" onClick={() => setMobileMenuOpen(false)} className="py-1.5 font-medium text-[#142B43]">How It Works</a>
            <a href="#about" onClick={() => setMobileMenuOpen(false)} className="py-1.5 font-medium text-[#142B43]">About</a>
            <a href="#contact" onClick={() => setMobileMenuOpen(false)} className="py-1.5 font-medium text-[#142B43]">Contact</a>
            <div className="pt-3 border-t border-slate-200 flex flex-col gap-2">
              {portalPath ? (
                <Link
                  to={portalPath}
                  onClick={() => setMobileMenuOpen(false)}
                  className="w-full text-center py-2 rounded-sm bg-[#142B43] text-white font-medium"
                >
                  Open {user?.role === "citizen" ? "Citizen Portal" : "Authority Portal"}
                </Link>
              ) : (
                <>
                  <Link
                    to="/login"
                    onClick={() => setMobileMenuOpen(false)}
                    className="w-full text-center py-2 rounded-sm border border-slate-300 font-medium text-[#142B43]"
                  >
                    Sign In
                  </Link>
                  <Link
                    to="/register"
                    onClick={() => setMobileMenuOpen(false)}
                    className="w-full text-center py-2 rounded-sm bg-[#1B9188] text-white font-medium"
                  >
                    Get Started
                  </Link>
                </>
              )}
            </div>
          </div>
        )}
      </header>

      <main className="w-full max-w-none m-0 flex-1">
        {/* B. Full-Viewport Hero Section Below Navbar */}
        <section
          id="home"
          aria-label="Hero"
          className="relative w-full min-h-[calc(100vh-88px)] bg-[#142B43] text-white overflow-hidden flex items-center"
        >
          {/* Sharp Highway Background with Subtle Scroll Parallax */}
          <motion.div
            aria-hidden
            className="absolute inset-0 will-change-transform"
            style={{
              y: reduce ? 0 : bgY,
              backgroundImage: "url('/images/hero-highway.jpg')",
              backgroundSize: "cover",
              backgroundPosition: "center",
            }}
          />
          {/* Subtle Transparent Navy Overlay for Readability */}
          <div
            className="absolute inset-0"
            style={{
              background:
                "linear-gradient(95deg, rgba(20, 43, 67, 0.72) 0%, rgba(20, 43, 67, 0.44) 55%, rgba(20, 43, 67, 0.20) 100%)",
            }}
          />

          {/* Subtle Geometric Hexagonal Line Accents */}
          <HexOutline className="hidden lg:block absolute -right-12 top-12 w-64 h-56 opacity-20 pointer-events-none" stroke="#1B9188" />
          <HexOutline className="hidden lg:block absolute right-24 bottom-8 w-36 h-32 opacity-25 pointer-events-none" stroke="#B77B43" />

          <div className="relative z-10 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 md:py-24">
            <div className="max-w-3xl">
              <div className="inline-flex items-center gap-3 mb-5">
                <span className="h-[2px] w-8 bg-[#B77B43]" aria-hidden />
                <span className="text-xs font-semibold uppercase tracking-[0.16em] text-[#5EEAD4]">
                  Intelligent Infrastructure Management Platform
                </span>
              </div>
              <h1 className="text-4xl sm:text-5xl lg:text-[3.5rem] font-bold tracking-tight leading-[1.08] text-white max-w-2xl">
                Building Safer Infrastructure Through Intelligence.
              </h1>
              <p className="text-base sm:text-lg text-slate-100 mt-5 max-w-xl leading-relaxed">
                Transforming infrastructure inspection, risk assessment and maintenance planning through intelligent technology and evidence-driven decisions.
              </p>

              <div className="flex flex-wrap gap-3.5 mt-8">
                <a
                  href="#solutions"
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-sm bg-[#1B9188] text-white text-sm font-semibold hover:bg-[#142B43] border border-transparent hover:border-[#1B9188] transition-colors"
                >
                  Explore the Platform
                  <ArrowRight size={16} />
                </a>
                <Link
                  to="/register"
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-sm bg-white text-[#142B43] text-sm font-semibold hover:bg-[#F4F6F8] transition-colors"
                >
                  Get Started
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* C. Interactive Public Infrastructure Stewardship Section */}
        <StewardshipSection />

        {/* D. Interactive Capabilities & Live Decision Simulator */}
        <CapabilityShowcase />

        {/* G. Citizens & Government Authorities Section */}
        <section id="impact" className="w-full bg-[#142B43] text-white relative overflow-hidden">
          <HexOutline className="hidden lg:block absolute right-10 top-10 w-52 h-46 opacity-15 pointer-events-none" stroke="#B77B43" />

          <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 md:py-20">
            <div className="max-w-2xl mb-10">
              <div className="inline-flex items-center gap-2.5 mb-2">
                <span className="h-[2px] w-6 bg-[#B77B43]" aria-hidden />
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#5EEAD4]">
                  Unified Accountability
                </p>
              </div>
              <h2 className="text-3xl font-bold tracking-tight text-white">
                Technology That Makes Infrastructure More Accountable.
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="bg-white/5 border border-white/15 p-6 sm:p-8 flex flex-col justify-between relative">
                <span className="absolute top-0 left-0 w-12 h-[3px] bg-[#1B9188]" aria-hidden />
                <div>
                  <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#5EEAD4]">
                    <Users size={15} /> For Citizens
                  </div>
                  <h3 className="text-xl font-bold text-white mt-2">
                    Report infrastructure issues and track their resolution.
                  </h3>
                  <p className="text-sm text-slate-300 mt-2.5 leading-relaxed">
                    Submit geotagged road, drainage, water, or streetlight complaints, see how your report strengthens asset priority, and verify before/after repair photographs.
                  </p>
                </div>
                <div className="mt-6">
                  <Link
                    to="/login"
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-sm bg-[#1B9188] text-white text-sm font-semibold hover:bg-[#B77B43] transition-colors"
                  >
                    Citizen Access <ArrowRight size={15} />
                  </Link>
                </div>
              </div>

              <div className="bg-white/5 border border-white/15 p-6 sm:p-8 flex flex-col justify-between relative">
                <span className="absolute top-0 left-0 w-12 h-[3px] bg-[#B77B43]" aria-hidden />
                <div>
                  <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#E9C98B]">
                    <Building2 size={15} /> For Government Authorities
                  </div>
                  <h3 className="text-xl font-bold text-white mt-2">
                    Inspect, assess, prioritize and optimize infrastructure maintenance.
                  </h3>
                  <p className="text-sm text-slate-300 mt-2.5 leading-relaxed">
                    Manage field inspections, monitor SLA escalations, run budget-aware maintenance optimization, and publish transparent resolution histories.
                  </p>
                </div>
                <div className="mt-6">
                  <Link
                    to="/authority-login"
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-sm bg-white text-[#142B43] text-sm font-semibold hover:bg-[#F4F6F8] transition-colors"
                  >
                    Authority Access <ShieldCheck size={15} />
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* H. Enterprise Footer */}
      <footer id="contact" className="w-full bg-[#0E1F32] text-slate-300 border-t border-white/10">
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
