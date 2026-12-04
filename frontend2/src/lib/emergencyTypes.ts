export type EmergencyIncidentType =
  | "Bridge Damage"
  | "Road Collapse"
  | "Flooding"
  | "Dangerous Pothole"
  | "Drainage Failure"
  | "Road Blockage"
  | "Structural Damage";

export type EmergencySeverity = "Critical" | "High" | "Medium" | "Low";

export type EmergencyLifecycleStatus =
  | "Reported"
  | "Verification"
  | "Priority Assessment"
  | "Team Assigned"
  | "Response in Progress"
  | "Resolved"
  | "Verified Closure";

export const EMERGENCY_WORKFLOW: EmergencyLifecycleStatus[] = [
  "Reported",
  "Verification",
  "Priority Assessment",
  "Team Assigned",
  "Response in Progress",
  "Resolved",
  "Verified Closure",
];

export type EscalationLevel =
  | "Normal"
  | "Level 1 — Field Supervisor"
  | "Level 2 — Chief Engineer"
  | "Level 3 — Commissioner Alert";

export interface EmergencyPriorityBreakdown {
  severity: number; // 0..25
  safetyExposure: number; // 0..20
  affectedPeople: number; // 0..15
  infraImportance: number; // 0..15
  accessibility: number; // 0..15
  timeElapsed: number; // 0..10
}

export interface EmergencyPriority {
  score: number; // 0..100
  breakdown: EmergencyPriorityBreakdown;
  explanation: string;
  isDemoCalculation: true;
}

export interface EmergencyTimelineEvent {
  id: string;
  timestamp: string;
  actor: string;
  status?: EmergencyLifecycleStatus;
  action: string;
  note?: string;
}

export interface EmergencyIncident {
  id: string;
  title: string;
  type: EmergencyIncidentType;
  severity: EmergencySeverity;
  status: EmergencyLifecycleStatus;
  locationName: string;
  zone: string;
  lonlat: [number, number];
  affectedRoadSegment?: [number, number][];
  hazardRadiusM: number;
  description: string;
  affectedPeople: number;
  safetyExposureRating: number; // 1..5
  infraImportanceRating: number; // 1..5
  accessibilityRating: number; // 1..5 (5 = hardest/most blocked)
  reportedAt: string;
  slaMinutes: number;
  deadlineAt: string;
  assignedTeamId: string | null;
  beforePhotoUrl?: string;
  afterPhotoUrl?: string;
  resolutionNotes?: string;
  priority: EmergencyPriority;
  timeline: EmergencyTimelineEvent[];
}

export interface ResponseTeam {
  id: string;
  name: string;
  specialization: EmergencyIncidentType[];
  availability: "Available" | "Deployed" | "Standby";
  operatingLocation: string;
  lonlat: [number, number];
  assignedIncidentIds: string[];
}

export interface EmergencyNotification {
  id: string;
  incidentId: string;
  level: "critical" | "warning" | "info";
  message: string;
  timestamp: string;
}
