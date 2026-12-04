import { ArrowLeft, CheckCircle2 } from "lucide-react";
import { Link } from "react-router-dom";

export function BrandMarkLight({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden>
      <rect x="2" y="16" width="20" height="3.5" rx="0.5" fill="#168C83" />
      <rect x="2" y="10.25" width="14" height="3.5" rx="0.5" fill="#FFFFFF" />
      <rect x="2" y="4.5" width="8" height="3.5" rx="0.5" fill="#93C5FD" />
    </svg>
  );
}

export function BrandMarkDark({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden>
      <rect x="2" y="16" width="20" height="3.5" rx="0.5" fill="#10243A" />
      <rect x="2" y="10.25" width="14" height="3.5" rx="0.5" fill="#1769AA" />
      <rect x="2" y="4.5" width="8" height="3.5" rx="0.5" fill="#168C83" />
    </svg>
  );
}

export function AuthSplitShell({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div
      className="min-h-screen grid grid-cols-1 lg:grid-cols-2 bg-white text-[#1E293B]"
      style={{ fontFamily: "'Inter', system-ui, sans-serif" }}
    >
      {/* Left Side — Enterprise Brand Visual */}
      <div className="relative hidden lg:flex flex-col justify-between p-12 bg-[#10243A] text-white overflow-hidden">
        <img
          src="/images/auth-bridge.jpg"
          alt="Aerial view of modern highway bridge infrastructure"
          className="absolute inset-0 w-full h-full object-cover opacity-40"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(180deg, rgba(16, 36, 58, 0.88) 0%, rgba(16, 36, 58, 0.76) 45%, rgba(16, 36, 58, 0.94) 100%)",
          }}
        />

        <div className="relative z-10 flex items-center justify-between">
          <Link to="/" className="inline-flex items-center gap-2.5 text-lg font-semibold tracking-tight text-white">
            <BrandMarkLight size={26} />
            <span>INFRAPath</span>
          </Link>
          <span className="text-xs font-medium text-slate-300 border border-white/20 px-2.5 py-1 rounded-sm">
            Enterprise Civic Platform
          </span>
        </div>

        <div className="relative z-10 max-w-lg my-auto">
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#5EEAD4] mb-3">
            Infrastructure Decision Intelligence
          </p>
          <h1 className="text-4xl font-semibold tracking-tight leading-[1.15] text-white">
            Intelligent Infrastructure. Accountable Decisions.
          </h1>
          <p className="text-base text-slate-200 mt-4 leading-relaxed">
            Bringing infrastructure inspection, risk intelligence and maintenance planning together in one platform.
          </p>
        </div>

        <div className="relative z-10 border-t border-white/15 pt-6 grid grid-cols-2 gap-4 text-xs text-slate-200">
          <div className="flex items-start gap-2">
            <CheckCircle2 size={15} className="text-[#168C83] shrink-0 mt-0.5" />
            <span>Explainable risk &amp; priority scoring across road, drain, and lighting networks</span>
          </div>
          <div className="flex items-start gap-2">
            <CheckCircle2 size={15} className="text-[#168C83] shrink-0 mt-0.5" />
            <span>End-to-end auditability from citizen evidence to verified resolution</span>
          </div>
        </div>
      </div>

      {/* Right Side — Clean White Form Surface */}
      <div className="flex flex-col justify-between px-6 py-8 sm:px-12 lg:px-16 bg-white">
        <div className="flex items-center justify-between">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#64748B] hover:text-[#10243A] transition-colors"
          >
            <ArrowLeft size={14} /> Back to Home
          </Link>
          <div className="lg:hidden flex items-center">
            <img
              src="/images/infrapath-logo.jpg"
              alt="INFRAPath"
              className="h-12 w-auto object-contain"
            />
          </div>
        </div>

        <div className="w-full max-w-[420px] mx-auto my-auto py-8">{children}</div>

        <div className="text-xs text-[#64748B] flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4">
          <span>INFRAPath Platform</span>
          <span>Demonstration Mode (Mock Auth)</span>
        </div>
      </div>
    </div>
  );
}
