import { AlertCircle, Building2, Eye, EyeOff, Users } from "lucide-react";
import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { AuthSplitShell } from "../../components/auth/AuthSplitShell";
import { type AuthRole, useAuthStore } from "../../lib/authStore";

export function AuthorityLoginPage() {
  const nav = useNavigate();
  const loc = useLocation();
  const login = useAuthStore((s) => s.login);

  const [role, setRole] = useState<AuthRole>("commissioner");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const from = (loc.state as { from?: string } | null)?.from;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!email.includes("@")) {
      setError("Please enter a valid official email address.");
      return;
    }
    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }

    const res = login(email, password, "authority", role);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    if (rememberMe) {
      try {
        localStorage.setItem("infrapath.remember.authority", email.trim());
      } catch {
        /* ignore */
      }
    }
    const target = from && from !== "/citizen" ? from : role === "engineer" ? "/inspection" : "/decision";
    nav(target, { replace: true });
  };

  const fillDemo = (selectedRole: "engineer" | "commissioner") => {
    setRole(selectedRole);
    setEmail(selectedRole === "engineer" ? "engineer@infrapath.demo" : "commissioner@infrapath.demo");
    setPassword("password123");
    setError(null);
  };

  return (
    <AuthSplitShell>
      <div>
        <div className="flex items-center justify-between gap-2 mb-6">
          <div className="w-[210px] h-[58px] overflow-hidden flex items-center">
            <img src="/images/infrapath-logo.jpg" alt="INFRAPath" className="w-full h-full object-contain scale-[1.6] origin-center" />
          </div>
          <span className="text-[11px] font-medium px-2 py-0.5 rounded-sm bg-[#F5F7FA] border border-slate-200 text-[#64748B]">
            Demo Authentication
          </span>
        </div>

        <h2 className="text-2xl font-semibold tracking-tight text-[#10243A]">Authority Portal</h2>
        <p className="text-sm text-[#64748B] mt-1">
          Sign in with your municipal engineering or commissioner credentials.
        </p>

        <form onSubmit={handleSubmit} className="mt-5 flex flex-col gap-4" noValidate>
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 p-3 rounded-sm bg-red-50 border border-red-200 text-xs text-red-800"
            >
              <AlertCircle size={15} className="shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <span className="block text-xs font-medium text-[#1E293B] mb-1.5">Authority Role</span>
            <div className="grid grid-cols-2 gap-2">
              {(["engineer", "commissioner"] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRole(r)}
                  className={`px-3 py-2 text-xs font-medium rounded-sm border transition-colors ${
                    role === r
                      ? "bg-[#10243A] text-white border-[#10243A]"
                      : "bg-white text-[#1E293B] border-slate-300 hover:bg-[#F5F7FA]"
                  }`}
                >
                  {r === "engineer" ? "Field Engineer" : "Commissioner / Admin"}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="auth-email" className="block text-xs font-medium text-[#1E293B] mb-1.5">
              Official email
            </label>
            <input
              id="auth-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="commissioner@infrapath.demo"
              className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-sm bg-white text-[#1E293B] focus:outline-none focus:border-[#1769AA] focus:ring-1 focus:ring-[#1769AA]"
            />
          </div>

          <div>
            <label htmlFor="auth-pass" className="block text-xs font-medium text-[#1E293B] mb-1.5">
              Password
            </label>
            <div className="relative">
              <input
                id="auth-pass"
                type={showPassword ? "text" : "password"}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="w-full pl-3.5 pr-10 py-2.5 text-sm border border-slate-300 rounded-sm bg-white text-[#1E293B] focus:outline-none focus:border-[#1769AA] focus:ring-1 focus:ring-[#1769AA]"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#64748B] hover:text-[#10243A]"
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between text-xs">
            <label className="inline-flex items-center gap-2 text-[#1E293B] cursor-pointer">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="rounded border-slate-300 text-[#1769AA] focus:ring-[#1769AA]"
              />
              <span>Remember me</span>
            </label>
            <Link to="/forgot-password" className="font-medium text-[#1769AA] hover:underline">
              Forgot password?
            </Link>
          </div>

          <button
            type="submit"
            className="inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-sm bg-[#10243A] text-white text-sm font-medium hover:bg-[#1769AA] transition-colors"
          >
            <Building2 size={15} />
            Sign In to Authority Portal
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => fillDemo("engineer")}
              className="py-2 rounded-sm border border-slate-200 bg-[#F5F7FA] text-xs font-medium text-[#1E293B] hover:bg-slate-200/70"
            >
              Demo Engineer
            </button>
            <button
              type="button"
              onClick={() => fillDemo("commissioner")}
              className="py-2 rounded-sm border border-slate-200 bg-[#F5F7FA] text-xs font-medium text-[#1E293B] hover:bg-slate-200/70"
            >
              Demo Commissioner
            </button>
          </div>
        </form>

        <div className="mt-6 pt-5 border-t border-slate-200">
          <Link
            to="/login"
            className="flex items-center justify-between px-3.5 py-2.5 rounded-sm border border-slate-200 bg-[#F5F7FA] text-xs text-[#10243A] hover:border-[#1769AA] transition-colors"
          >
            <span className="inline-flex items-center gap-2 font-medium">
              <Users size={15} className="text-[#168C83]" />
              Citizen Portal Login
            </span>
            <span className="text-[#1769AA] font-medium">Sign in →</span>
          </Link>
        </div>
      </div>
    </AuthSplitShell>
  );
}
