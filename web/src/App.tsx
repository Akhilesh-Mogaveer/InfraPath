import { lazy, Suspense } from "react";
import { Route, Routes, useLocation } from "react-router-dom";
import { DemoPanel } from "./components/DemoPanel";
import { Footer } from "./components/Footer";
import { Header } from "./components/Header";
import { ProtectedRoute } from "./components/auth/ProtectedRoute";

const LandingPage = lazy(() => import("./pages/Landing").then((m) => ({ default: m.LandingPage })));
const LoginPage = lazy(() => import("./pages/auth/LoginPage").then((m) => ({ default: m.LoginPage })));
const RegisterPage = lazy(() => import("./pages/auth/RegisterPage").then((m) => ({ default: m.RegisterPage })));
const AuthorityLoginPage = lazy(() => import("./pages/auth/AuthorityLoginPage").then((m) => ({ default: m.AuthorityLoginPage })));
const ForgotPasswordPage = lazy(() => import("./pages/auth/ForgotPasswordPage").then((m) => ({ default: m.ForgotPasswordPage })));
const CitizenPortalPage = lazy(() => import("./pages/CitizenPortal").then((m) => ({ default: m.CitizenPortalPage })));
const CitizenReportPage = lazy(() => import("./pages/citizen/CitizenReportPage").then((m) => ({ default: m.CitizenReportPage })));
const CitizenMyReportsPage = lazy(() => import("./pages/citizen/CitizenMyReportsPage").then((m) => ({ default: m.CitizenMyReportsPage })));
const CitizenReportDetailPage = lazy(() => import("./pages/citizen/CitizenReportDetailPage").then((m) => ({ default: m.CitizenReportDetailPage })));
const CitizenNearbyMapPage = lazy(() => import("./pages/citizen/CitizenNearbyMapPage").then((m) => ({ default: m.CitizenNearbyMapPage })));
const CitizenProfilePage = lazy(() => import("./pages/citizen/CitizenProfilePage").then((m) => ({ default: m.CitizenProfilePage })));

const Briefing = lazy(() => import("./pages/Briefing").then((m) => ({ default: m.Briefing })));
const Planner = lazy(() => import("./pages/Planner").then((m) => ({ default: m.Planner })));
const EquityPage = lazy(() => import("./pages/Equity").then((m) => ({ default: m.EquityPage })));
const PolicyPage = lazy(() => import("./pages/Policy").then((m) => ({ default: m.PolicyPage })));
const ReportPage = lazy(() => import("./pages/Report").then((m) => ({ default: m.ReportPage })));
const TrackPage = lazy(() => import("./pages/Track").then((m) => ({ default: m.TrackPage })));
const GrievancesPage = lazy(() => import("./pages/Grievances").then((m) => ({ default: m.GrievancesPage })));
const GrievanceSubmitPage = lazy(() => import("./pages/GrievanceSubmit").then((m) => ({ default: m.GrievanceSubmitPage })));
const GrievanceDetailPage = lazy(() => import("./pages/GrievanceDetail").then((m) => ({ default: m.GrievanceDetailPage })));
const GrievanceAnalyticsPage = lazy(() => import("./pages/GrievanceAnalytics").then((m) => ({ default: m.GrievanceAnalyticsPage })));
const DecisionCenterPage = lazy(() => import("./pages/DecisionCenter").then((m) => ({ default: m.DecisionCenterPage })));
const InspectionLabPage = lazy(() => import("./pages/InspectionLab").then((m) => ({ default: m.InspectionLabPage })));
const EmergencyResponsePage = lazy(() => import("./pages/EmergencyResponse").then((m) => ({ default: m.EmergencyResponsePage })));

const STANDALONE_PATHS = ["/", "/login", "/register", "/authority-login", "/forgot-password", "/citizen", "/report", "/track"];

export function App() {
  const loc = useLocation();
  const isStandalone = STANDALONE_PATHS.some((p) =>
    p === "/" ? loc.pathname === "/" : loc.pathname.startsWith(p),
  );

  if (isStandalone) {
    return (
      <>
        <Suspense fallback={null}>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/authority-login" element={<AuthorityLoginPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route
              path="/citizen"
              element={
                <ProtectedRoute redirectTo="/login">
                  <CitizenPortalPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/citizen/report"
              element={
                <ProtectedRoute redirectTo="/login">
                  <CitizenReportPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/citizen/reports"
              element={
                <ProtectedRoute redirectTo="/login">
                  <CitizenMyReportsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/citizen/reports/:id"
              element={
                <ProtectedRoute redirectTo="/login">
                  <CitizenReportDetailPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/citizen/map"
              element={
                <ProtectedRoute redirectTo="/login">
                  <CitizenNearbyMapPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/citizen/profile"
              element={
                <ProtectedRoute redirectTo="/login">
                  <CitizenProfilePage />
                </ProtectedRoute>
              }
            />
            <Route path="/report" element={<ReportPage />} />
            <Route path="/track/:caseId" element={<TrackPage />} />
          </Routes>
        </Suspense>
        <DemoPanel />
      </>
    );
  }

  return (
    <div className="h-full flex flex-col lg:min-w-[1100px]">
      <Header />
      <main className="flex-1 min-h-0">
        <Suspense fallback={null}>
          <Routes>
            <Route path="/grievances/submit" element={<GrievanceSubmitPage />} />
            <Route path="/grievances/:id" element={<GrievanceDetailPage />} />
            <Route
              path="/briefing"
              element={
                <ProtectedRoute allowedRoles={["engineer", "commissioner"]} redirectTo="/authority-login">
                  <Briefing />
                </ProtectedRoute>
              }
            />
            <Route
              path="/planner"
              element={
                <ProtectedRoute allowedRoles={["engineer", "commissioner"]} redirectTo="/authority-login">
                  <Planner />
                </ProtectedRoute>
              }
            />
            <Route
              path="/equity"
              element={
                <ProtectedRoute allowedRoles={["engineer", "commissioner"]} redirectTo="/authority-login">
                  <EquityPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/policy"
              element={
                <ProtectedRoute allowedRoles={["engineer", "commissioner"]} redirectTo="/authority-login">
                  <PolicyPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/grievances"
              element={
                <ProtectedRoute allowedRoles={["engineer", "commissioner"]} redirectTo="/authority-login">
                  <GrievancesPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/grievances/analytics"
              element={
                <ProtectedRoute allowedRoles={["engineer", "commissioner"]} redirectTo="/authority-login">
                  <GrievanceAnalyticsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/decision"
              element={
                <ProtectedRoute allowedRoles={["engineer", "commissioner"]} redirectTo="/authority-login">
                  <DecisionCenterPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/inspection"
              element={
                <ProtectedRoute allowedRoles={["engineer", "commissioner"]} redirectTo="/authority-login">
                  <InspectionLabPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/emergency"
              element={
                <ProtectedRoute allowedRoles={["engineer", "commissioner"]} redirectTo="/authority-login">
                  <EmergencyResponsePage />
                </ProtectedRoute>
              }
            />
            <Route path="*" element={<p className="p-8">This page does not exist. Use the navigation above.</p>} />
          </Routes>
        </Suspense>
      </main>
      <Footer />
      <DemoPanel />
    </div>
  );
}
