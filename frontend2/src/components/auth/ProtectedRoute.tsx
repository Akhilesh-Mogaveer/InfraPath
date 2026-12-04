import { Navigate, useLocation } from "react-router-dom";
import { type AuthRole, useAuthStore } from "../../lib/authStore";

export function ProtectedRoute({
  allowedRoles,
  redirectTo = "/login",
  children,
}: {
  allowedRoles?: AuthRole[];
  redirectTo?: string;
  children: React.ReactNode;
}) {
  const user = useAuthStore((s) => s.user);
  const loc = useLocation();

  if (!user) {
    return <Navigate to={redirectTo} state={{ from: loc.pathname }} replace />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    const fallback = user.role === "citizen" ? "/citizen" : "/decision";
    return <Navigate to={fallback} replace />;
  }

  return <>{children}</>;
}
