import { create } from "zustand";
import { calculateEmergencyPriority, SLA_MINUTES_BY_SEVERITY } from "./emergencyEngine";
import type {
  EmergencyIncident,
  EmergencyIncidentType,
  EmergencyLifecycleStatus,
  EmergencyNotification,
  EmergencySeverity,
  ResponseTeam,
} from "./emergencyTypes";

const STORAGE_KEY = "infrapath.emergency.v1";

function minsAgo(m: number): string {
  return new Date(Date.now() - m * 60_000).toISOString();
}
function minsFromNow(m: number): string {
  return new Date(Date.now() + m * 60_000).toISOString();
}

function buildSeedTeams(): ResponseTeam[] {
  return [
    {
      id: "TM-ALPHA",
      name: "Rapid Structural Unit Alpha",
      specialization: ["Bridge Damage", "Structural Damage", "Road Collapse"],
      availability: "Deployed",
      operatingLocation: "Netravati Bridge Staging Yard",
      lonlat: [74.8595, 12.8465],
      assignedIncidentIds: ["EMG-901"],
    },
    {
      id: "TM-FLOOD",
      name: "Stormwater & Flood Response B",
      specialization: ["Flooding", "Drainage Failure", "Road Blockage"],
      availability: "Deployed",
      operatingLocation: "Pumpwell Depot",
      lonlat: [74.8648, 12.8712],
      assignedIncidentIds: ["EMG-902"],
    },
    {
      id: "TM-PAVE",
      name: "Pavement Emergency Crew C",
      specialization: ["Dangerous Pothole", "Road Collapse", "Road Blockage"],
      availability: "Available",
      operatingLocation: "Hampankatta Central Yard",
      lonlat: [74.8442, 12.8715],
      assignedIncidentIds: [],
    },
    {
      id: "TM-BRIDGE",
      name: "Heavy Bridge & Culvert Squad",
      specialization: ["Bridge Damage", "Structural Damage", "Drainage Failure"],
      availability: "Standby",
      operatingLocation: "Kottara Chowki Hub",
      lonlat: [74.8398, 12.9022],
      assignedIncidentIds: [],
    },
    {
      id: "TM-TRAFFIC",
      name: "Traffic & Barricade Unit D",
      specialization: ["Road Blockage", "Dangerous Pothole", "Flooding"],
      availability: "Available",
      operatingLocation: "Bejai Circle Outpost",
      lonlat: [74.8452, 12.8862],
      assignedIncidentIds: [],
    },
  ];
}

function buildSeedIncidents(): EmergencyIncident[] {
  const i1: EmergencyIncident = {
    id: "EMG-901",
    title: "Expansion joint shear on Netravati Bridge north approach",
    type: "Bridge Damage",
    severity: "Critical",
    status: "Response in Progress",
    locationName: "Netravati Bridge North Span, NH-66",
    zone: "Jeppinamogaru",
    lonlat: [74.8608, 12.8482],
    affectedRoadSegment: [
      [74.8598, 12.8468],
      [74.8615, 12.8495],
    ],
    hazardRadiusM: 180,
    description: "65mm vertical step separation on steel expansion joint; heavy freight traffic diverted to single lane.",
    affectedPeople: 12_500,
    safetyExposureRating: 5,
    infraImportanceRating: 5,
    accessibilityRating: 4,
    reportedAt: minsAgo(68),
    slaMinutes: 45,
    deadlineAt: minsAgo(23), // Overdue critical
    assignedTeamId: "TM-ALPHA",
    beforePhotoUrl: "/images/road-damage.jpg",
    priority: calculateEmergencyPriority({
      severity: "Critical",
      safetyExposureRating: 5,
      affectedPeople: 12_500,
      infraImportanceRating: 5,
      accessibilityRating: 4,
      minutesSinceReported: 68,
    }),
    timeline: [
      { id: "e1", timestamp: minsAgo(68), actor: "Highway Patrol", status: "Reported", action: "Emergency reported via patrol desk" },
      { id: "e2", timestamp: minsAgo(62), actor: "Control Room", status: "Verification", action: "Confirmed expansion joint displacement via field photo" },
      { id: "e3", timestamp: minsAgo(58), actor: "Priority Engine", status: "Priority Assessment", action: "Scored 92/100 (Critical arterial bridge)" },
      { id: "e4", timestamp: minsAgo(50), actor: "Duty Commissioner", status: "Team Assigned", action: "Dispatched Rapid Structural Unit Alpha" },
      { id: "e5", timestamp: minsAgo(32), actor: "TM-ALPHA Lead", status: "Response in Progress", action: "Steel plate bridging and lane barricading underway" },
    ],
  };

  const i2: EmergencyIncident = {
    id: "EMG-902",
    title: "Flash flooding & lane blockage at Pumpwell Underpass",
    type: "Flooding",
    severity: "Critical",
    status: "Team Assigned",
    locationName: "Pumpwell Junction Underpass",
    zone: "Kankanady",
    lonlat: [74.8654, 12.8698],
    affectedRoadSegment: [
      [74.8641, 12.8692],
      [74.8669, 12.8705],
    ],
    hazardRadiusM: 220,
    description: "0.7m standing stormwater blocking eastbound carriageway; ambulance corridor impacted.",
    affectedPeople: 9_800,
    safetyExposureRating: 5,
    infraImportanceRating: 5,
    accessibilityRating: 5,
    reportedAt: minsAgo(31),
    slaMinutes: 45,
    deadlineAt: minsFromNow(14),
    assignedTeamId: "TM-FLOOD",
    beforePhotoUrl: "/sample/blocked-drain.jpg",
    priority: calculateEmergencyPriority({
      severity: "Critical",
      safetyExposureRating: 5,
      affectedPeople: 9_800,
      infraImportanceRating: 5,
      accessibilityRating: 5,
      minutesSinceReported: 31,
    }),
    timeline: [
      { id: "e21", timestamp: minsAgo(31), actor: "Traffic Control", status: "Reported", action: "Flash flooding alert received" },
      { id: "e22", timestamp: minsAgo(25), actor: "Control Room", status: "Verification", action: "Verified culvert backflow" },
      { id: "e23", timestamp: minsAgo(20), actor: "Priority Engine", status: "Priority Assessment", action: "Scored 91/100 (Hospital access corridor)" },
      { id: "e24", timestamp: minsAgo(15), actor: "Duty Engineer", status: "Team Assigned", action: "Assigned Stormwater & Flood Response B with dewatering pump" },
    ],
  };

  const i3: EmergencyIncident = {
    id: "EMG-903",
    title: "Sub-grade road collapse near Bejai Market utility trench",
    type: "Road Collapse",
    severity: "High",
    status: "Priority Assessment",
    locationName: "Bejai Main Road",
    zone: "Bejai",
    lonlat: [74.8432, 12.8889],
    affectedRoadSegment: [
      [74.8424, 12.8881],
      [74.8441, 12.8897],
    ],
    hazardRadiusM: 120,
    description: "2.4m × 1.6m pavement subsidence above storm line; awaiting emergency crew assignment.",
    affectedPeople: 5_400,
    safetyExposureRating: 4,
    infraImportanceRating: 4,
    accessibilityRating: 3,
    reportedAt: minsAgo(52),
    slaMinutes: 120,
    deadlineAt: minsFromNow(68),
    assignedTeamId: null,
    beforePhotoUrl: "/images/road-damage.jpg",
    priority: calculateEmergencyPriority({
      severity: "High",
      safetyExposureRating: 4,
      affectedPeople: 5_400,
      infraImportanceRating: 4,
      accessibilityRating: 3,
      minutesSinceReported: 52,
    }),
    timeline: [
      { id: "e31", timestamp: minsAgo(52), actor: "Ward Inspector", status: "Reported", action: "Road subsidence reported" },
      { id: "e32", timestamp: minsAgo(40), actor: "Control Room", status: "Verification", action: "Confirmed void beneath asphalt slab" },
      { id: "e33", timestamp: minsAgo(35), actor: "Priority Engine", status: "Priority Assessment", action: "Ready for team dispatch (Awaiting response)" },
    ],
  };

  const i4: EmergencyIncident = {
    id: "EMG-904",
    title: "Deep arterial pothole hazard at Jyoti Circle",
    type: "Dangerous Pothole",
    severity: "High",
    status: "Verification",
    locationName: "Jyoti Circle (Ambedkar Circle)",
    zone: "Hampankatta",
    lonlat: [74.8481, 12.8732],
    hazardRadiusM: 90,
    description: "Water-filled pothole causing sudden braking at major junction.",
    affectedPeople: 6_200,
    safetyExposureRating: 4,
    infraImportanceRating: 4,
    accessibilityRating: 2,
    reportedAt: minsAgo(22),
    slaMinutes: 120,
    deadlineAt: minsFromNow(98),
    assignedTeamId: null,
    beforePhotoUrl: "/images/road-damage.jpg",
    priority: calculateEmergencyPriority({
      severity: "High",
      safetyExposureRating: 4,
      affectedPeople: 6_200,
      infraImportanceRating: 4,
      accessibilityRating: 2,
      minutesSinceReported: 22,
    }),
    timeline: [
      { id: "e41", timestamp: minsAgo(22), actor: "Citizen Escalation", status: "Reported", action: "Escalated from 3 citizen reports" },
      { id: "e42", timestamp: minsAgo(14), actor: "Control Room", status: "Verification", action: "Under verification for immediate patch dispatch" },
    ],
  };

  const i5: EmergencyIncident = {
    id: "EMG-905",
    title: "Urwa Market main storm grate blockage cleared",
    type: "Drainage Failure",
    severity: "Medium",
    status: "Verified Closure",
    locationName: "Urwa Market Bus Bay",
    zone: "Urwa",
    lonlat: [74.8351, 12.8934],
    hazardRadiusM: 70,
    description: "Collapsed grating replaced and culvert cleared prior to peak commute.",
    affectedPeople: 2_800,
    safetyExposureRating: 3,
    infraImportanceRating: 3,
    accessibilityRating: 2,
    reportedAt: minsAgo(420),
    slaMinutes: 360,
    deadlineAt: minsAgo(60),
    assignedTeamId: null,
    beforePhotoUrl: "/sample/blocked-drain.jpg",
    afterPhotoUrl: "/images/hero-highway.jpg",
    resolutionNotes: "Installed heavy-duty ductile iron grate and flushed 40m storm line.",
    priority: calculateEmergencyPriority({
      severity: "Medium",
      safetyExposureRating: 3,
      affectedPeople: 2_800,
      infraImportanceRating: 3,
      accessibilityRating: 2,
      minutesSinceReported: 120,
    }),
    timeline: [
      { id: "e51", timestamp: minsAgo(420), actor: "Control Room", status: "Reported", action: "Drainage failure logged" },
      { id: "e52", timestamp: minsAgo(390), actor: "Control Room", status: "Verification", action: "Verified damaged storm grate" },
      { id: "e53", timestamp: minsAgo(375), actor: "Priority Engine", status: "Priority Assessment", action: "Priority 56/100" },
      { id: "e54", timestamp: minsAgo(355), actor: "Duty Engineer", status: "Team Assigned", action: "Assigned Stormwater & Flood Response B" },
      { id: "e55", timestamp: minsAgo(300), actor: "TM-FLOOD", status: "Response in Progress", action: "Grate replacement in progress" },
      { id: "e56", timestamp: minsAgo(240), actor: "TM-FLOOD", status: "Resolved", action: "Flow restored and site cleared" },
      { id: "e57", timestamp: minsAgo(210), actor: "Duty Commissioner", status: "Verified Closure", action: "After-repair photo verified and closed" },
    ],
  };

  return [i1, i2, i3, i4, i5];
}

function buildSeedNotifications(): EmergencyNotification[] {
  return [
    {
      id: "EN-1",
      incidentId: "EMG-901",
      level: "critical",
      message: "EMG-901 (Netravati Bridge) breached 45-min SLA by 23 min — Level 3 Commissioner Alert.",
      timestamp: minsAgo(5),
    },
    {
      id: "EN-2",
      incidentId: "EMG-902",
      level: "warning",
      message: "EMG-902 (Pumpwell Underpass Flooding) has 14 min remaining before SLA breach.",
      timestamp: minsAgo(2),
    },
    {
      id: "EN-3",
      incidentId: "EMG-903",
      level: "info",
      message: "EMG-903 (Bejai Road Collapse) is awaiting emergency team assignment.",
      timestamp: minsAgo(10),
    },
  ];
}

function loadState(): {
  incidents: EmergencyIncident[];
  teams: ResponseTeam[];
  notifications: EmergencyNotification[];
} {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.incidents) && Array.isArray(parsed.teams)) {
        return parsed;
      }
    }
  } catch {
    /* ignore */
  }
  return {
    incidents: buildSeedIncidents(),
    teams: buildSeedTeams(),
    notifications: buildSeedNotifications(),
  };
}

function saveState(incidents: EmergencyIncident[], teams: ResponseTeam[], notifications: EmergencyNotification[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ incidents, teams, notifications }));
  } catch {
    /* ignore */
  }
}

export interface RegisterEmergencyInput {
  title: string;
  type: EmergencyIncidentType;
  severity: EmergencySeverity;
  locationName: string;
  zone: string;
  lonlat: [number, number];
  description: string;
  affectedPeople: number;
  safetyExposureRating: number;
  infraImportanceRating: number;
  accessibilityRating: number;
  beforePhotoUrl?: string;
}

interface EmergencyStore {
  incidents: EmergencyIncident[];
  teams: ResponseTeam[];
  notifications: EmergencyNotification[];
  registerEmergency: (input: RegisterEmergencyInput) => EmergencyIncident;
  assignTeam: (incidentId: string, teamId: string, actor: string) => void;
  advanceLifecycle: (
    incidentId: string,
    nextStatus: EmergencyLifecycleStatus,
    actor: string,
    note?: string,
    afterPhotoUrl?: string,
  ) => { ok: true } | { ok: false; error: string };
  dismissNotification: (id: string) => void;
  resetEmergencyDemo: () => void;
}

const initial = loadState();

export const useEmergencyStore = create<EmergencyStore>((set, get) => ({
  incidents: initial.incidents,
  teams: initial.teams,
  notifications: initial.notifications,

  registerEmergency: (input) => {
    const now = new Date().toISOString();
    const id = `EMG-${Math.floor(910 + Math.random() * 89)}`;
    const slaMinutes = SLA_MINUTES_BY_SEVERITY[input.severity];
    const deadlineAt = new Date(Date.now() + slaMinutes * 60_000).toISOString();

    const priority = calculateEmergencyPriority({
      severity: input.severity,
      safetyExposureRating: input.safetyExposureRating,
      affectedPeople: input.affectedPeople,
      infraImportanceRating: input.infraImportanceRating,
      accessibilityRating: input.accessibilityRating,
      minutesSinceReported: 0,
    });

    const created: EmergencyIncident = {
      id,
      title: input.title.trim(),
      type: input.type,
      severity: input.severity,
      status: "Reported",
      locationName: input.locationName.trim(),
      zone: input.zone.trim() || "Central",
      lonlat: input.lonlat,
      hazardRadiusM: input.severity === "Critical" ? 180 : 100,
      description: input.description.trim(),
      affectedPeople: input.affectedPeople,
      safetyExposureRating: input.safetyExposureRating,
      infraImportanceRating: input.infraImportanceRating,
      accessibilityRating: input.accessibilityRating,
      reportedAt: now,
      slaMinutes,
      deadlineAt,
      assignedTeamId: null,
      beforePhotoUrl: input.beforePhotoUrl,
      priority,
      timeline: [
        {
          id: `ev-${Date.now()}`,
          timestamp: now,
          actor: "Command Center",
          status: "Reported",
          action: `Registered ${input.severity} ${input.type} emergency at ${input.locationName}`,
        },
      ],
    };

    const notif: EmergencyNotification = {
      id: `EN-${Date.now()}`,
      incidentId: id,
      level: input.severity === "Critical" ? "critical" : "warning",
      message: `New ${input.severity} emergency ${id}: ${created.title}`,
      timestamp: now,
    };

    const nextIncidents = [created, ...get().incidents];
    const nextNotifs = [notif, ...get().notifications];
    saveState(nextIncidents, get().teams, nextNotifs);
    set({ incidents: nextIncidents, notifications: nextNotifs });
    return created;
  },

  assignTeam: (incidentId, teamId, actor) => {
    const now = new Date().toISOString();
    const { incidents, teams, notifications } = get();
    const targetTeam = teams.find((t) => t.id === teamId);
    if (!targetTeam) return;

    const nextTeams = teams.map((t) => {
      const filteredIds = t.assignedIncidentIds.filter((id) => id !== incidentId);
      if (t.id === teamId) {
        const updatedIds = [...filteredIds, incidentId];
        return { ...t, assignedIncidentIds: updatedIds, availability: "Deployed" as const };
      }
      return {
        ...t,
        assignedIncidentIds: filteredIds,
        availability: filteredIds.length > 0 ? ("Deployed" as const) : ("Available" as const),
      };
    });

    const nextIncidents = incidents.map((inc) => {
      if (inc.id !== incidentId) return inc;
      const shouldAdvance =
        inc.status === "Reported" || inc.status === "Verification" || inc.status === "Priority Assessment";
      const nextStatus: EmergencyLifecycleStatus = shouldAdvance ? "Team Assigned" : inc.status;
      return {
        ...inc,
        assignedTeamId: teamId,
        status: nextStatus,
        timeline: [
          ...inc.timeline,
          {
            id: `ev-${Date.now()}`,
            timestamp: now,
            actor,
            status: nextStatus,
            action: `Assigned ${targetTeam.name} (${targetTeam.operatingLocation})`,
          },
        ],
      };
    });

    const notif: EmergencyNotification = {
      id: `EN-${Date.now()}`,
      incidentId,
      level: "info",
      message: `${targetTeam.name} assigned to ${incidentId}.`,
      timestamp: now,
    };
    const nextNotifs = [notif, ...notifications];
    saveState(nextIncidents, nextTeams, nextNotifs);
    set({ incidents: nextIncidents, teams: nextTeams, notifications: nextNotifs });
  },

  advanceLifecycle: (incidentId, nextStatus, actor, note, afterPhotoUrl) => {
    const now = new Date().toISOString();
    const { incidents, teams, notifications } = get();
    const current = incidents.find((i) => i.id === incidentId);
    if (!current) return { ok: false, error: "Incident not found." };

    if (nextStatus === "Verified Closure" || nextStatus === "Resolved") {
      const hasNote = Boolean(note?.trim() || current.resolutionNotes?.trim());
      const hasPhoto = Boolean(afterPhotoUrl || current.afterPhotoUrl);
      if (!hasNote || !hasPhoto) {
        return {
          ok: false,
          error: "Resolution notes and after-repair photographic evidence are required before closing an emergency.",
        };
      }
    }

    const isClosed = nextStatus === "Resolved" || nextStatus === "Verified Closure";
    const nextIncidents = incidents.map((inc) => {
      if (inc.id !== incidentId) return inc;
      return {
        ...inc,
        status: nextStatus,
        afterPhotoUrl: afterPhotoUrl ?? inc.afterPhotoUrl,
        resolutionNotes: note?.trim() ? note.trim() : inc.resolutionNotes,
        timeline: [
          ...inc.timeline,
          {
            id: `ev-${Date.now()}`,
            timestamp: now,
            actor,
            status: nextStatus,
            action: `Lifecycle updated to ${nextStatus}`,
            note: note?.trim() || undefined,
          },
        ],
      };
    });

    let nextTeams = teams;
    if (isClosed && current.assignedTeamId) {
      nextTeams = teams.map((t) => {
        if (t.id !== current.assignedTeamId) return t;
        const remaining = t.assignedIncidentIds.filter((id) => id !== incidentId);
        return {
          ...t,
          assignedIncidentIds: remaining,
          availability: remaining.length > 0 ? ("Deployed" as const) : ("Available" as const),
        };
      });
    }

    saveState(nextIncidents, nextTeams, notifications);
    set({ incidents: nextIncidents, teams: nextTeams });
    return { ok: true };
  },

  dismissNotification: (id) => {
    const nextNotifs = get().notifications.filter((n) => n.id !== id);
    saveState(get().incidents, get().teams, nextNotifs);
    set({ notifications: nextNotifs });
  },

  resetEmergencyDemo: () => {
    const incidents = buildSeedIncidents();
    const teams = buildSeedTeams();
    const notifications = buildSeedNotifications();
    saveState(incidents, teams, notifications);
    set({ incidents, teams, notifications });
  },
}));
