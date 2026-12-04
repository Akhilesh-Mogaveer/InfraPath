import type {
  EmergencyIncident,
  EmergencyIncidentType,
  EmergencyPriority,
  EmergencySeverity,
  EscalationLevel,
  ResponseTeam,
} from "./emergencyTypes";

export const EMERGENCY_TYPES: EmergencyIncidentType[] = [
  "Bridge Damage",
  "Road Collapse",
  "Flooding",
  "Dangerous Pothole",
  "Drainage Failure",
  "Road Blockage",
  "Structural Damage",
];

export const SLA_MINUTES_BY_SEVERITY: Record<EmergencySeverity, number> = {
  Critical: 45,
  High: 120,
  Medium: 360,
  Low: 1440,
};

const SEV_RATING: Record<EmergencySeverity, number> = {
  Critical: 5,
  High: 4,
  Medium: 3,
  Low: 2,
};

/**
 * Explainable Rule-Based Emergency Priority Calculation (Sample / Demo Logic).
 * Clearly marked as a deterministic calculation, not a live AI prediction.
 */
export function calculateEmergencyPriority(input: {
  severity: EmergencySeverity;
  safetyExposureRating: number; // 1..5
  affectedPeople: number;
  infraImportanceRating: number; // 1..5
  accessibilityRating: number; // 1..5
  minutesSinceReported: number;
}): EmergencyPriority {
  const severity = Math.round((SEV_RATING[input.severity] / 5) * 25);
  const safetyExposure = Math.round((Math.min(5, Math.max(1, input.safetyExposureRating)) / 5) * 20);
  const affectedPeople = Math.min(15, Math.round((Math.max(1, input.affectedPeople) / 10_000) * 15));
  const infraImportance = Math.round((Math.min(5, Math.max(1, input.infraImportanceRating)) / 5) * 15);
  const accessibility = Math.round((Math.min(5, Math.max(1, input.accessibilityRating)) / 5) * 15);
  const timeElapsed = Math.min(10, Math.round((Math.max(0, input.minutesSinceReported) / 180) * 10));

  const score = Math.min(
    100,
    severity + safetyExposure + affectedPeople + infraImportance + accessibility + timeElapsed,
  );

  const explanation = `Priority ${score}/100 (Rule-Based Demo): ${input.severity} severity (+${severity}), safety exposure ${input.safetyExposureRating}/5 (+${safetyExposure}), ${input.affectedPeople.toLocaleString("en-IN")} affected (+${affectedPeople}), asset criticality ${input.infraImportanceRating}/5 (+${infraImportance}), access constraint ${input.accessibilityRating}/5 (+${accessibility}), ${Math.round(input.minutesSinceReported)}m elapsed (+${timeElapsed}).`;

  return {
    score,
    breakdown: {
      severity,
      safetyExposure,
      affectedPeople,
      infraImportance,
      accessibility,
      timeElapsed,
    },
    explanation,
    isDemoCalculation: true,
  };
}

export function getEscalationStatus(
  incident: Pick<EmergencyIncident, "status" | "severity" | "deadlineAt">,
  nowMs: number,
): { overdue: boolean; remainingMinutes: number; level: EscalationLevel } {
  if (incident.status === "Resolved" || incident.status === "Verified Closure") {
    return { overdue: false, remainingMinutes: 0, level: "Normal" };
  }
  const diffMin = Math.round((new Date(incident.deadlineAt).getTime() - nowMs) / 60_000);
  const overdue = diffMin < 0;

  let level: EscalationLevel = "Normal";
  if (overdue && (incident.severity === "Critical" || diffMin <= -60)) {
    level = "Level 3 — Commissioner Alert";
  } else if (overdue || (incident.severity === "Critical" && diffMin <= 15)) {
    level = "Level 2 — Chief Engineer";
  } else if (diffMin <= 30) {
    level = "Level 1 — Field Supervisor";
  }

  return { overdue, remainingMinutes: diffMin, level };
}

export function recommendTeamForIncident(
  incident: Pick<EmergencyIncident, "type">,
  teams: ResponseTeam[],
): ResponseTeam | null {
  const matching = teams.filter((t) => t.specialization.includes(incident.type));
  const pool = matching.length > 0 ? matching : teams;
  const available = pool.find((t) => t.availability === "Available" || t.availability === "Standby");
  return available ?? pool[0] ?? null;
}
