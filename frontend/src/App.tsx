import { motion, MotionConfig, useReducedMotion } from "framer-motion";
import { lazy, Suspense, useEffect } from "react";
import { Route, Routes, useLocation } from "react-router-dom";
import { DemoTour } from "./components/DemoTour";
import { DemoPanel } from "./components/DemoPanel";
import { Footer } from "./components/Footer";
import { Header } from "./components/Header";
import { Toaster } from "./components/Toast";
import { ProtectedRoute } from "./components/auth/ProtectedRoute";
import { useAuthStore } from "./lib/authStore";

// One chunk per screen; MapLibre ends up in a shared chunk loaded with the first map.
const Home = lazy(() => import("./pages/Home").then((m) => ({ default: m.Home })));
const Briefing = lazy(() => import("./pages/Briefing").then((m) => ({ default: m.Briefing })));
const Planner = lazy(() => import("./pages/Planner").then((m) => ({ default: m.Planner })));
const EquityPage = lazy(() => import("./pages/Equity").then((m) => ({ default: m.EquityPage })));
const PolicyPage = lazy(() => import("./pages/Policy").then((m) => ({ default: m.PolicyPage })));
const MunicipalData = lazy(() => import("./pages/MunicipalData").then((m) => ({ default: m.MunicipalData })));
const IntelligencePage = lazy(() => import("./pages/Intelligence").then((m) => ({ default: m.IntelligencePage })));
const ReportPage = lazy(() => import("./pages/Report").then((m) => ({ default: m.ReportPage })));
const TrackPage = lazy(() => import("./pages/Track").then((m) => ({ default: m.TrackPage })));
const GuidePage = lazy(() => import("./pages/Guide").then((m) => ({ default: m.GuidePage })));

const STANDALONE = ["/welcome", "/login", "/register", "/authority-login", "/forgot-password", "/citizen", "/report", "/track", "/status"];
const STAFF = ["engineer", "commissioner"] as const;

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
const GrievancesPage = lazy(() => import("./pages/Grievances").then((m) => ({ default: m.GrievancesPage })));
const GrievanceSubmitPage = lazy(() => import("./pages/GrievanceSubmit").then((m) => ({ default: m.GrievanceSubmitPage })));
const GrievanceDetailPage = lazy(() => import("./pages/GrievanceDetail").then((m) => ({ default: m.GrievanceDetailPage })));
const GrievanceAnalyticsPage = lazy(() => import("./pages/GrievanceAnalytics").then((m) => ({ default: m.GrievanceAnalyticsPage })));
const DecisionCenterPage = lazy(() => import("./pages/DecisionCenter").then((m) => ({ default: m.DecisionCenterPage })));
const InspectionLabPage = lazy(() => import("./pages/InspectionLab").then((m) => ({ default: m.InspectionLabPage })));
const WorkVerificationPage = lazy(() => import("./pages/WorkVerification").then((m) => ({ default: m.WorkVerificationPage })));
const ComplaintStatusPage = lazy(() => import("./pages/ComplaintStatus").then((m) => ({ default: m.ComplaintStatusPage })));
const EmergencyResponsePage = lazy(() => import("./pages/EmergencyResponse").then((m) => ({ default: m.EmergencyResponsePage })));

export function App() {
  const loc = useLocation();
  // A stored session may have been signed out elsewhere or wiped: ask the server once per load.
  useEffect(() => { useAuthStore.getState().check(); }, []);
  const standalone = STANDALONE.some((p) => loc.pathname.startsWith(p));
  if (standalone) {
    return (
      <>
        <Suspense fallback={null}><Routes>
          <Route path="/welcome" element={<LandingPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/authority-login" element={<AuthorityLoginPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/citizen" element={<ProtectedRoute redirectTo="/login"><CitizenPortalPage /></ProtectedRoute>} />
          <Route path="/citizen/report" element={<ProtectedRoute redirectTo="/login"><CitizenReportPage /></ProtectedRoute>} />
          <Route path="/citizen/reports" element={<ProtectedRoute redirectTo="/login"><CitizenMyReportsPage /></ProtectedRoute>} />
          <Route path="/citizen/reports/:id" element={<ProtectedRoute redirectTo="/login"><CitizenReportDetailPage /></ProtectedRoute>} />
          <Route path="/citizen/map" element={<ProtectedRoute redirectTo="/login"><CitizenNearbyMapPage /></ProtectedRoute>} />
          <Route path="/citizen/profile" element={<ProtectedRoute redirectTo="/login"><CitizenProfilePage /></ProtectedRoute>} />
          <Route path="/report" element={<ReportPage />} />
          <Route path="/track/:caseId" element={<TrackPage />} />
          <Route path="/status" element={<ComplaintStatusPage />} />
          <Route path="/status/:ref" element={<ComplaintStatusPage />} />
        </Routes></Suspense>
        <DemoPanel />
        <DemoTour />
      </>
    );
  }
  return (
    <ProtectedRoute allowedRoles={[...STAFF]} redirectTo="/welcome">
      <div className="h-full flex min-w-[1100px]">
        <Header />
        <div className="flex-1 min-w-0 flex flex-col my-2 mr-2 rounded-lg bg-card shadow-[var(--shadow-sheet)] overflow-hidden">
          <main id="main" className="flex-1 min-h-0 overflow-y-auto">
            <Suspense fallback={null}>
              <PageFade key={loc.pathname}>
                <Routes location={loc}>
                  <Route path="/today" element={<Home />} />
                  <Route path="/" element={<Briefing />} />
                  <Route path="/planner" element={<Planner />} />
                  <Route path="/equity" element={<EquityPage />} />
                  <Route path="/intelligence" element={<IntelligencePage />} />
                  <Route path="/policy" element={<PolicyPage />} />
                  <Route path="/municipal" element={<MunicipalData />} />
                  <Route path="/guide" element={<GuidePage />} />
                  <Route path="/decision" element={<DecisionCenterPage />} />
                  <Route path="/grievances" element={<GrievancesPage />} />
                  <Route path="/grievances/submit" element={<GrievanceSubmitPage />} />
                  <Route path="/grievances/analytics" element={<GrievanceAnalyticsPage />} />
                  <Route path="/grievances/:id" element={<GrievanceDetailPage />} />
                  <Route path="/inspection" element={<InspectionLabPage />} />
                  <Route path="/verification" element={<WorkVerificationPage />} />
                  <Route path="/emergency" element={<EmergencyResponsePage />} />
                  <Route path="*" element={<p className="p-8">This page does not exist. Use the navigation on the left.</p>} />
                </Routes>
              </PageFade>
            </Suspense>
          </main>
          <Footer />
        </div>
        <DemoPanel />
        <DemoTour />
        <Toaster />
      </div>
    </ProtectedRoute>
  );
}

/** A short settle when you change page: the new screen fades in and rises 4px. Nothing else animates on load. */
function PageFade({ children }: { children: React.ReactNode }) {
  const reduce = useReducedMotion();
  return (
    <MotionConfig reducedMotion="user">
      <motion.div className="min-h-full" initial={reduce ? false : { opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, ease: [0.25, 1, 0.5, 1] }}>
        {children}
      </motion.div>
    </MotionConfig>
  );
}
