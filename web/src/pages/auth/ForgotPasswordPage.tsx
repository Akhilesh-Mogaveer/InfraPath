import { AlertCircle, CheckCircle2 } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { AuthSplitShell } from "../../components/auth/AuthSplitShell";
import { useAuthStore } from "../../lib/authStore";

export function ForgotPasswordPage() {
  const requestPasswordReset = useAuthStore((s) => s.requestPasswordReset);
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    if (!email.includes("@")) {
      setError("Please enter a valid email address.");
      return;
    }
    const res = requestPasswordReset(email);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setSuccess(res.message);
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

        <h2 className="text-2xl font-semibold tracking-tight text-[#10243A]">Reset password</h2>
        <p className="text-sm text-[#64748B] mt-1">
          Enter your registered email address to receive simulated recovery instructions.
        </p>

        <form onSubmit={handleSubmit} className="mt-6 flex flex-col gap-4" noValidate>
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 p-3 rounded-sm bg-red-50 border border-red-200 text-xs text-red-800"
            >
              <AlertCircle size={15} className="shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}
          {success && (
            <div
              role="status"
              className="flex items-start gap-2 p-3 rounded-sm bg-emerald-50 border border-emerald-200 text-xs text-emerald-800"
            >
              <CheckCircle2 size={15} className="shrink-0 mt-0.5" />
              <span>{success}</span>
            </div>
          )}

          <div>
            <label htmlFor="rst-email" className="block text-xs font-medium text-[#1E293B] mb-1.5">
              Email address
            </label>
            <input
              id="rst-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="citizen@infrapath.demo"
              className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-sm bg-white text-[#1E293B] focus:outline-none focus:border-[#1769AA] focus:ring-1 focus:ring-[#1769AA]"
            />
          </div>

          <button
            type="submit"
            className="py-2.5 px-4 rounded-sm bg-[#10243A] text-white text-sm font-medium hover:bg-[#1769AA] transition-colors"
          >
            Send Recovery Instructions
          </button>
        </form>

        <p className="mt-6 pt-5 border-t border-slate-200 text-xs text-[#64748B]">
          Remembered your password?{" "}
          <Link to="/login" className="font-semibold text-[#1769AA] hover:underline">
            Return to Sign In
          </Link>
        </p>
      </div>
    </AuthSplitShell>
  );
}
