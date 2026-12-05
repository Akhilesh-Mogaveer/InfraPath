/**
 * Demo mode: one complaint taken from a resident's report to a verified repair, played on its own.
 *
 * Nothing is mocked. Each step signs in as the demo account that would really do it (resident, engineer,
 * commissioner), calls the same endpoint the page's own buttons call, and opens the page where the result
 * shows. The run creates a real new case, so it stays in the data afterwards like any other. When the demo
 * ends, the visitor's own session (or none) is put back.
 *
 * The runner lives here, outside React, so it keeps going while pages mount and unmount; the mounted
 * <DemoTour> registers the router's navigate and the query cache with it.
 */
import { create } from "zustand";
import { type AuthRole, type AuthUser, SESSION_KEY, useAuthStore } from "./authStore";
import { ops } from "./api";
import { useUI } from "./store";

// The published demo accounts (backend/app/auth.py DEMO_USERS); the sign-in pages show the same password.
const DEMO_PASSWORD = "password123";
const ACCOUNTS: Record<AuthRole, { email: string; portal: "citizen" | "authority" }> = {
  citizen: { email: "citizen@infrapath.demo", portal: "citizen" },
  engineer: { email: "engineer@infrapath.demo", portal: "authority" },
  commissioner: { email: "commissioner@infrapath.demo", portal: "authority" },
};

export interface TourCtx {
  spot?: { asset_id: string; lon: number; lat: number; officer: string; department: string };
  reportId?: string;
  caseId?: string;
  title?: string;
  rank?: number | null;
  queueSize?: number;
  proofId?: string;
}

export interface TourStep {
  id: string;
  who: AuthRole | "public";
  title: string;
  text: (c: TourCtx) => string;
}

export const TOUR: TourStep[] = [
  { id: "report", who: "citizen", title: "A resident reports a pothole",
    text: (c) => c.reportId
      ? `Rohan Prabhu sent report ${c.reportId} with a photo and a pin on ${c.spot?.asset_id}. It is now in his reports, marked Received.`
      : "Rohan Prabhu, a resident, opens the citizen portal, takes a photo of a pothole and drops a pin on the road." },
  { id: "case", who: "engineer", title: "It becomes a case and is ranked",
    text: (c) => `The server matched the report to road ${c.spot?.asset_id}, opened case ${c.caseId}, read the damage from the photo and ranked it${c.rank ? ` ${c.rank} of ${c.queueSize}` : ""} in the city's repair queue. The engineer opens it.` },
  { id: "review", who: "engineer", title: "The engineer checks it",
    text: () => "R. Kulkarni, the roads engineer, marks it Under Review. The resident's page shows the same step." },
  { id: "assign", who: "engineer", title: "An officer is named",
    text: (c) => `${c.spot?.officer} of the ${c.spot?.department} is named to fix it. The time taken is measured against the department's 48-hour target.` },
  { id: "work", who: "engineer", title: "Work starts",
    text: () => "The crew is on site: the grievance moves to In Progress. From here it can only close with proof of the finished work." },
  { id: "proof", who: "engineer", title: "The officer sends proof of work",
    text: (c) => `Two photos of the patched road go up as proof ${c.proofId ?? ""}. The server checks each one: clear enough, a new picture, taken after the officer was named, and near the road.` },
  { id: "verify", who: "commissioner", title: "Someone else verifies it",
    text: () => "The commissioner's office, not the officer who sent it, compares the complaint photo with the proof and approves it. That closes the grievance and takes it out of the repair queue." },
  { id: "status", who: "public", title: "The resident sees it fixed",
    text: (c) => `Anyone with report number ${c.reportId} can look it up, without signing in: every stage done, how fast it was handled, and the verified photos of the repair.` },
];

const DWELL = 6500;

class Stopped extends Error {}

interface TourState {
  running: boolean;
  paused: boolean;
  done: boolean;
  step: number;
  busy: boolean;
  error: string | null;
  ctx: TourCtx;
  /** 0..1 through the current step's viewing time */
  progress: number;
  start: () => void;
  pause: () => void;
  resume: () => void;
  skip: () => void;
  stop: () => void;
  retry: () => void;
}

type Host = { nav: (to: string) => void; refresh: () => Promise<unknown> };
let host: Host | null = null;
export const registerTourHost = (h: Host | null) => { host = h; };

let saved: { token: string; user: AuthUser } | null = null;
let startPath = "/welcome";
let runId = 0;
let skipNow = false;

export const useTour = create<TourState>((set, get) => {
  const alive = (id: number) => { if (id !== runId || !get().running) throw new Stopped(); };

  /** Wait for the viewer, counting only time that is not paused. */
  const wait = async (id: number, ms: number) => {
    let left = ms;
    skipNow = false;
    while (left > 0) {
      await new Promise((r) => setTimeout(r, 100));
      alive(id);
      if (skipNow) break;
      if (!get().paused) left -= 100;
      set({ progress: 1 - left / ms });
    }
  };

  const as = async (role: AuthRole) => {
    const u = useAuthStore.getState().user;
    if (u?.role === role) return;
    const a = ACCOUNTS[role];
    const r = await useAuthStore.getState().login(a.email, DEMO_PASSWORD, a.portal, role === "citizen" ? undefined : role);
    if (!r.ok) throw new Error(`Could not sign in as the demo ${role}: ${r.error}`);
  };
  const go = (to: string) => host?.nav(to);
  const refresh = async () => { await host?.refresh(); };
  /** Bring the part of the page that changes into view and mark it for a moment. */
  const spot = async (id: number, sel: string) => {
    for (let n = 0; n < 30; n++) {      // the page may still be loading
      const el = document.querySelector<HTMLElement>(`[data-tour="${sel}"]`);
      if (el) {
        el.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" });
        el.classList.remove("tour-spot");
        void el.offsetWidth;
        el.classList.add("tour-spot");
        setTimeout(() => el.classList.remove("tour-spot"), 2600);
        return;
      }
      await new Promise((r) => setTimeout(r, 150));
      alive(id);
    }
  };
  const patch = (c: Partial<TourCtx>) => set({ ctx: { ...get().ctx, ...c } });

  const photoBlob = async (url: string) => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Could not load the demo photo ${url}`);
    return res.blob();
  };

  async function runStep(id: number, i: number) {
    const c = get().ctx;
    switch (TOUR[i].id) {
      case "report": {
        await as("citizen");
        go("/citizen/report");
        const spot = await (await fetch("/api/demo/tour/spot")).json();
        if (!spot.asset_id) throw new Error(spot.detail ?? "No free road to report on.");
        patch({ spot });
        await wait(id, 3500);
        const fd = new FormData();
        fd.append("lat", String(spot.lat));
        fd.append("lon", String(spot.lon));
        fd.append("category", "pothole");
        fd.append("gps_accuracy_m", "5");
        fd.append("note", "Deep pothole in the left lane, two-wheelers swerving around it.");
        fd.append("photo", await photoBlob("/images/road-damage.jpg"), "pothole.jpg");
        const r = await ops.report(fd);
        patch({ reportId: r.report_id, caseId: r.case_id, title: r.grievance.title, rank: r.rank, queueSize: r.queue_size });
        go(`/citizen/reports/${r.case_id}`);
        break;
      }
      case "case":
        await as("engineer");
        go(`/grievances/${c.caseId}`);
        break;
      case "review":
        go(`/grievances/${c.caseId}`);
        await spot(id, "handling");
        await wait(id, 1500);
        await ops.setStatus(c.caseId!, "Under Review");
        break;
      case "assign":
        await spot(id, "handling");
        await wait(id, 1200);
        await ops.assign(c.caseId!, c.spot!.officer);
        break;
      case "work":
        await spot(id, "handling");
        await wait(id, 1200);
        await ops.setStatus(c.caseId!, "In Progress");
        break;
      case "proof": {
        await wait(id, 1200);
        const fd = new FormData();
        for (const n of ["after-patch-7.jpg", "after-patch-8.jpg"]) {
          fd.append("files", await photoBlob(`/api/demo/photos/${n}?case=${c.caseId}`), n);
        }
        fd.append("note", "Saw-cut the broken area, laid and compacted hot-mix, sealed the joint.");
        const g = await ops.submitProof(c.caseId!, fd);
        patch({ proofId: g.proof_id ?? undefined });
        await refresh();
        await wait(id, 400);
        await spot(id, "proof");
        break;
      }
      case "verify":
        await as("commissioner");
        go(`/verification?proof=${c.proofId}`);
        await wait(id, 2500);
        await spot(id, "decide");
        await wait(id, 2000);
        await ops.decideProof(c.proofId!, "approve", "Patch and road edge visible in both photos.");
        break;
      case "status":
        go(`/status/${c.reportId}`);
        await refresh();
        await wait(id, 1500);
        await spot(id, "photos");
        break;
    }
    await refresh();
  }

  async function loop(id: number, from: number) {
    try {
      for (let i = from; i < TOUR.length; i++) {
        set({ step: i, busy: true, progress: 0, error: null });
        await runStep(id, i);
        alive(id);
        set({ busy: false });
        await wait(id, DWELL);
      }
      set({ done: true, busy: false, progress: 1 });
    } catch (e) {
      if (e instanceof Stopped) return;
      set({ busy: false, error: (e as Error).message });
    }
  }

  return {
    running: false, paused: false, done: false, step: 0, busy: false, error: null, ctx: {}, progress: 0,
    start: () => {
      const { token, user } = useAuthStore.getState();
      saved = token && user ? { token, user } : null;
      startPath = location.pathname + location.search;
      runId += 1;
      set({ running: true, paused: false, done: false, step: 0, error: null, ctx: {}, progress: 0 });
      loop(runId, 0);
    },
    pause: () => set({ paused: true }),
    resume: () => set({ paused: false }),
    skip: () => { skipNow = true; },
    retry: () => { runId += 1; set({ error: null, paused: false }); loop(runId, get().step); },
    stop: () => {
      runId += 1;
      set({ running: false, paused: false, busy: false, error: null });
      // Put back the visitor's own session, or none.
      if (saved) {
        localStorage.setItem(SESSION_KEY, JSON.stringify(saved));
        useAuthStore.setState({ token: saved.token, user: saved.user });
        useUI.getState().setRole(saved.user.view ?? saved.user.role);
      } else {
        localStorage.removeItem(SESSION_KEY);
        useAuthStore.setState({ token: null, user: null });
      }
      go(saved ? startPath : "/welcome");
      host?.refresh();
    },
  };
});
