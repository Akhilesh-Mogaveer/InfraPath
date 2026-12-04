import { lazy, Suspense } from "react";
import { Route, Routes, useLocation } from "react-router-dom";
import { DemoPanel } from "./components/DemoPanel";
import { Footer } from "./components/Footer";
import { Header } from "./components/Header";
import { Toaster } from "./components/Toast";

// One chunk per screen; MapLibre ends up in a shared chunk loaded with the first map.
const Briefing = lazy(() => import("./pages/Briefing").then((m) => ({ default: m.Briefing })));
const Planner = lazy(() => import("./pages/Planner").then((m) => ({ default: m.Planner })));
const EquityPage = lazy(() => import("./pages/Equity").then((m) => ({ default: m.EquityPage })));
const PolicyPage = lazy(() => import("./pages/Policy").then((m) => ({ default: m.PolicyPage })));
const IntelligencePage = lazy(() => import("./pages/Intelligence").then((m) => ({ default: m.IntelligencePage })));
const ReportPage = lazy(() => import("./pages/Report").then((m) => ({ default: m.ReportPage })));
const TrackPage = lazy(() => import("./pages/Track").then((m) => ({ default: m.TrackPage })));

export function App() {
  const loc = useLocation();
  const citizen = loc.pathname.startsWith("/report") || loc.pathname.startsWith("/track");
  if (citizen) {
    return (
      <>
        <Suspense fallback={null}><Routes>
          <Route path="/report" element={<ReportPage />} />
          <Route path="/track/:caseId" element={<TrackPage />} />
        </Routes></Suspense>
        <DemoPanel />
      </>
    );
  }
  return (
    <div className="h-full flex flex-col min-w-[1100px]">
      <Header />
      <main className="flex-1 min-h-0">
        <Suspense fallback={null}><Routes>
          <Route path="/" element={<Briefing />} />
          <Route path="/planner" element={<Planner />} />
          <Route path="/equity" element={<EquityPage />} />
          <Route path="/intelligence" element={<IntelligencePage />} />
          <Route path="/policy" element={<PolicyPage />} />
          <Route path="*" element={<p className="p-8">This page does not exist. Use the navigation above.</p>} />
        </Routes></Suspense>
      </main>
      <Footer />
      <DemoPanel />
      <Toaster />
    </div>
  );
}
