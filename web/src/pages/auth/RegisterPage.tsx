import { AlertCircle, Eye, EyeOff } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AuthSplitShell } from "../../components/auth/AuthSplitShell";
import { useAuthStore } from "../../lib/authStore";

export function RegisterPage() {
  const nav = useNavigate();
  const registerCitizen = useAuthStore((s) => s.registerCitizen);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (name.trim().length < 2) {
      setError("Please enter your full name.");
      return;
    }
    if (!email.includes("@")) {
      setError("Please enter a valid email address.");
      return;
    }
    if (phone.trim().length < 7) {
      setError("Please enter a valid phone number.");
      return;
    }
    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }

    const res = registerCitizen(name, email, phone, password);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    nav("/citizen", { replace: true });
  };

  return (
    <AuthSplitShell>
      <div>
        <div className="flex items-center justify-between gap-2 mb-5">
          <div className="w-[210px] h-[58px] overflow-hidden flex items-center">
            <img src="/images/infrapath-logo.jpg" alt="INFRAPath" className="w-full h-full object-contain scale-[1.6] origin-center" />
          </div>
          <span className="text-[11px] font-medium px-2 py-0.5 rounded-sm bg-[#F5F7FA] border border-slate-200 text-[#64748B]">
            Demo Authentication
          </span>
        </div>

        <h2 className="text-2xl font-semibold tracking-tight text-[#10243A]">Create your account</h2>
        <p className="text-sm text-[#64748B] mt-1">
          Register as a citizen to report issues and track municipal resolution.
        </p>

        <form onSubmit={handleSubmit} className="mt-5 flex flex-col gap-3.5" noValidate>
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
            <label htmlFor="reg-name" className="block text-xs font-medium text-[#1E293B] mb-1">
              Full name
            </label>
            <input
              id="reg-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Priya D'Silva"
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-sm bg-white text-[#1E293B] focus:outline-none focus:border-[#1769AA] focus:ring-1 focus:ring-[#1769AA]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="reg-email" className="block text-xs font-medium text-[#1E293B] mb-1">
                Email address
              </label>
              <input
                id="reg-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="priya@example.com"
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-sm bg-white text-[#1E293B] focus:outline-none focus:border-[#1769AA] focus:ring-1 focus:ring-[#1769AA]"
              />
            </div>

            <div>
              <label htmlFor="reg-phone" className="block text-xs font-medium text-[#1E293B] mb-1">
                Phone number
              </label>
              <input
                id="reg-phone"
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98450 00000"
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-sm bg-white text-[#1E293B] focus:outline-none focus:border-[#1769AA] focus:ring-1 focus:ring-[#1769AA]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="reg-pass" className="block text-xs font-medium text-[#1E293B] mb-1">
              Password (minimum 6 characters)
            </label>
            <div className="relative">
              <input
                id="reg-pass"
                type={showPassword ? "text" : "password"}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Create a password"
                className="w-full pl-3.5 pr-10 py-2 text-sm border border-slate-300 rounded-sm bg-white text-[#1E293B] focus:outline-none focus:border-[#1769AA] focus:ring-1 focus:ring-[#1769AA]"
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

          <div>
            <label htmlFor="reg-conf" className="block text-xs font-medium text-[#1E293B] mb-1">
              Confirm password
            </label>
            <input
              id="reg-conf"
              type={showPassword ? "text" : "password"}
              required
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              placeholder="Re-enter your password"
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-sm bg-white text-[#1E293B] focus:outline-none focus:border-[#1769AA] focus:ring-1 focus:ring-[#1769AA]"
            />
          </div>

          <button
            type="submit"
            className="mt-1 py-2.5 px-4 rounded-sm bg-[#10243A] text-white text-sm font-medium hover:bg-[#1769AA] transition-colors"
          >
            Create Account
          </button>
        </form>

        <p className="mt-5 pt-4 border-t border-slate-200 text-xs text-[#64748B]">
          Already have an account?{" "}
          <Link to="/login" className="font-semibold text-[#1769AA] hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </AuthSplitShell>
  );
}
