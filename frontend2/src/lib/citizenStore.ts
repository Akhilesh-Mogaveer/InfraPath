import { create } from "zustand";

export type CitizenDamageType =
  | "Pothole"
  | "Road Crack"
  | "Damaged Road"
  | "Waterlogging"
  | "Other";

export type CitizenReportSeverity = "High" | "Medium" | "Low";

export type CitizenReportStatus =
  | "Submitted"
  | "Under Inspection"
  | "Assigned"
  | "In Progress"
  | "Resolved";

export const CITIZEN_TIMELINE_STEPS: CitizenReportStatus[] = [
  "Submitted",
  "Under Inspection",
  "Assigned",
  "In Progress",
  "Resolved",
];

export interface CitizenTimelineEvent {
  status: CitizenReportStatus;
  timestamp: string;
  note: string;
}

export interface CitizenReport {
  id: string;
  damageType: CitizenDamageType;
  severity: CitizenReportSeverity;
  description: string;
  locationName: string;
  lonlat: [number, number];
  gpsAccuracyM: number;
  photoUrl?: string;
  submittedAt: string;
  status: CitizenReportStatus;
  assignedDepartment: string;
  authorityUpdate: string;
  resolutionPhotoUrl?: string;
  timeline: CitizenTimelineEvent[];
}

export interface CitizenNotification {
  id: string;
  reportId: string;
  title: string;
  message: string;
  timestamp: string;
  read: boolean;
}

const STORAGE_KEY = "infrapath.citizen.portal.v1";

function hoursAgo(h: number): string {
  return new Date(Date.now() - h * 3600_000).toISOString();
}

const DEMO_POTHOLE_PHOTO = "/images/road-damage.jpg";
const DEMO_AFTER_PHOTO =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="380" viewBox="0 0 640 380"><rect width="640" height="380" fill="#334155"/><rect y="260" width="640" height="120" fill="#1E293B"/><rect x="150" y="130" width="340" height="140" rx="6" fill="#475569" stroke="#168C83" stroke-width="4"/><text x="24" y="40" fill="#FFFFFF" font-family="sans-serif" font-size="18" font-weight="600">AFTER REPAIR — Resurfaced Asphalt Patch</text><text x="24" y="66" fill="#5EEAD4" font-family="monospace" font-size="13">Verified by Municipal Roads Engineering Team (Demo)</text></svg>`,
  );

function buildSeedReports(): CitizenReport[] {
  return [
    {
      id: "CIT-4101",
      damageType: "Pothole",
      severity: "High",
      description: "Deep pothole filled with rainwater near Jyoti Circle bus bay causing vehicles to swerve.",
      locationName: "Jyoti Circle (Ambedkar Circle), Hampankatta",
      lonlat: [74.8481, 12.8732],
      gpsAccuracyM: 8,
      photoUrl: DEMO_POTHOLE_PHOTO,
      submittedAt: hoursAgo(36),
      status: "In Progress",
      assignedDepartment: "Roads & Highways Department",
      authorityUpdate: "Hot-mix asphalt crew mobilized to Jyoti Circle; milling scheduled tonight.",
      timeline: [
        { status: "Submitted", timestamp: hoursAgo(36), note: "Citizen report received with GPS & photo." },
        { status: "Under Inspection", timestamp: hoursAgo(28), note: "Field inspector verified 1.2m × 0.8m asphalt crater." },
        { status: "Assigned", timestamp: hoursAgo(18), note: "Assigned to Roads & Highways Department (Exec. Eng.)." },
        { status: "In Progress", timestamp: hoursAgo(4), note: "Repair crew on site with cold-mix barrier." },
      ],
    },
    {
      id: "CIT-4102",
      damageType: "Waterlogging",
      severity: "High",
      description: "Blocked stormwater culvert causing ankle-deep waterlogging across the left lane.",
      locationName: "Pumpwell Junction, NH-66",
      lonlat: [74.8654, 12.8698],
      gpsAccuracyM: 10,
      photoUrl: "/sample/blocked-drain.jpg",
      submittedAt: hoursAgo(20),
      status: "Under Inspection",
      assignedDepartment: "Stormwater & Drainage Division",
      authorityUpdate: "Drainage inspection team dispatched to assess culvert siltation.",
      timeline: [
        { status: "Submitted", timestamp: hoursAgo(20), note: "Report logged with geotagged drain photo." },
        { status: "Under Inspection", timestamp: hoursAgo(9), note: "Assigned to ward drainage engineer for inspection." },
      ],
    },
    {
      id: "CIT-4103",
      damageType: "Road Crack",
      severity: "Medium",
      description: "Longitudinal cracking along utility trench beside Bejai Market entrance.",
      locationName: "Bejai Main Road, near Market",
      lonlat: [74.8432, 12.8889],
      gpsAccuracyM: 12,
      submittedAt: hoursAgo(10),
      status: "Submitted",
      assignedDepartment: "Pending Triage",
      authorityUpdate: "Awaiting initial engineering triage.",
      timeline: [
        { status: "Submitted", timestamp: hoursAgo(10), note: "Report submitted to INFRAPath queue." },
      ],
    },
    {
      id: "CIT-4098",
      damageType: "Damaged Road",
      severity: "Medium",
      description: "Broken pavement edge near Urwa Market bus stop.",
      locationName: "Urwa Market Bus Bay",
      lonlat: [74.8351, 12.8934],
      gpsAccuracyM: 7,
      photoUrl: DEMO_POTHOLE_PHOTO,
      submittedAt: hoursAgo(72),
      status: "Resolved",
      assignedDepartment: "Roads & Highways Department",
      authorityUpdate: "Edge break repaired, compacted, and cleared for traffic.",
      resolutionPhotoUrl: DEMO_AFTER_PHOTO,
      timeline: [
        { status: "Submitted", timestamp: hoursAgo(72), note: "Citizen report submitted." },
        { status: "Under Inspection", timestamp: hoursAgo(62), note: "Confirmed pavement edge spalling." },
        { status: "Assigned", timestamp: hoursAgo(48), note: "Assigned to Ward 14 road maintenance crew." },
        { status: "In Progress", timestamp: hoursAgo(24), note: "Surface cleaned and primed." },
        { status: "Resolved", timestamp: hoursAgo(6), note: "Resurfaced and verified with after-repair photo." },
      ],
    },
  ];
}

function buildSeedNotifications(): CitizenNotification[] {
  return [
    {
      id: "NTF-1",
      reportId: "CIT-4101",
      title: "Crew dispatched for CIT-4101",
      message: "Your pothole report at Jyoti Circle is now In Progress. Roads & Highways crew is on site.",
      timestamp: hoursAgo(4),
      read: false,
    },
    {
      id: "NTF-2",
      reportId: "CIT-4102",
      title: "Inspection started for CIT-4102",
      message: "Stormwater & Drainage Division moved your Pumpwell waterlogging report to Under Inspection.",
      timestamp: hoursAgo(9),
      read: false,
    },
    {
      id: "NTF-3",
      reportId: "CIT-4098",
      title: "Resolved: CIT-4098 at Urwa Market",
      message: "Repair completed and verified with an after-repair photograph.",
      timestamp: hoursAgo(6),
      read: true,
    },
  ];
}

function loadState(): { reports: CitizenReport[]; notifications: CitizenNotification[] } {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { reports: CitizenReport[]; notifications: CitizenNotification[] };
      if (Array.isArray(parsed.reports) && Array.isArray(parsed.notifications)) {
        return parsed;
      }
    }
  } catch {
    /* ignore */
  }
  return { reports: buildSeedReports(), notifications: buildSeedNotifications() };
}

function saveState(reports: CitizenReport[], notifications: CitizenNotification[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ reports, notifications }));
  } catch {
    /* ignore */
  }
}

export interface SubmitCitizenReportInput {
  damageType: CitizenDamageType;
  severity: CitizenReportSeverity;
  description: string;
  locationName: string;
  lonlat: [number, number];
  gpsAccuracyM: number;
  photoUrl?: string;
}

interface CitizenStore {
  reports: CitizenReport[];
  notifications: CitizenNotification[];
  submitReport: (input: SubmitCitizenReportInput) => CitizenReport;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  resetDemoData: () => void;
}

const initial = loadState();

export const useCitizenStore = create<CitizenStore>((set, get) => ({
  reports: initial.reports,
  notifications: initial.notifications,

  submitReport: (input) => {
    const now = new Date().toISOString();
    const id = `CIT-${Math.floor(4200 + Math.random() * 799)}`;
    const dept =
      input.damageType === "Waterlogging"
        ? "Stormwater & Drainage Division"
        : "Roads & Highways Department";

    const created: CitizenReport = {
      id,
      damageType: input.damageType,
      severity: input.severity,
      description: input.description.trim(),
      locationName: input.locationName.trim(),
      lonlat: input.lonlat,
      gpsAccuracyM: input.gpsAccuracyM,
      photoUrl: input.photoUrl,
      submittedAt: now,
      status: "Submitted",
      assignedDepartment: dept,
      authorityUpdate: "Report received and queued for engineering inspection (session demo).",
      timeline: [
        {
          status: "Submitted",
          timestamp: now,
          note: `Submitted (${input.damageType}, ${input.severity} severity) at ${input.locationName}.`,
        },
      ],
    };

    const notif: CitizenNotification = {
      id: `NTF-${Date.now()}`,
      reportId: id,
      title: `Report ${id} submitted`,
      message: `Your ${input.damageType.toLowerCase()} report at ${input.locationName} has been logged.`,
      timestamp: now,
      read: false,
    };

    const nextReports = [created, ...get().reports];
    const nextNotifications = [notif, ...get().notifications];
    saveState(nextReports, nextNotifications);
    set({ reports: nextReports, notifications: nextNotifications });
    return created;
  },

  markNotificationRead: (id) => {
    const next = get().notifications.map((n) => (n.id === id ? { ...n, read: true } : n));
    saveState(get().reports, next);
    set({ notifications: next });
  },

  markAllNotificationsRead: () => {
    const next = get().notifications.map((n) => ({ ...n, read: true }));
    saveState(get().reports, next);
    set({ notifications: next });
  },

  resetDemoData: () => {
    const reports = buildSeedReports();
    const notifications = buildSeedNotifications();
    saveState(reports, notifications);
    set({ reports, notifications });
  },
}));
