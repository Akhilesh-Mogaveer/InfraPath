import { create } from "zustand";

export type Role = "citizen" | "engineer" | "commissioner";

interface UI {
  role: Role;
  setRole: (r: Role) => void;
  selected: string | null;
  select: (id: string | null) => void;
  /** live recolouring from the delay simulator: asset id -> projected index and risk class */
  simClass: { id: string; rc: number; index: number } | null;
  setSimClass: (v: { id: string; rc: number; index: number } | null) => void;
  /** assets highlighted by the planner */
  highlight: string[];
  setHighlight: (ids: string[]) => void;
  demoOpen: boolean;
  toggleDemo: () => void;
  flyTo: { lonlat: [number, number]; zoom?: number; key: number } | null;
  fly: (lonlat: [number, number], zoom?: number) => void;
}

export const useUI = create<UI>((set) => ({
  role: (localStorage.getItem("infrapath.role") as Role) || "commissioner",
  setRole: (role) => {
    localStorage.setItem("infrapath.role", role);
    set({ role });
  },
  selected: null,
  select: (selected) => set({ selected, simClass: null }),
  simClass: null,
  setSimClass: (simClass) => set({ simClass }),
  highlight: [],
  setHighlight: (highlight) => set({ highlight }),
  demoOpen: false,
  toggleDemo: () => set((s) => ({ demoOpen: !s.demoOpen })),
  flyTo: null,
  fly: (lonlat, zoom) => set({ flyTo: { lonlat, zoom, key: Date.now() } }),
}));

export const roleLabel: Record<Role, string> = {
  citizen: "Citizen",
  engineer: "Engineer",
  commissioner: "Commissioner",
};
