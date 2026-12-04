import { create } from "zustand";
import {
  calculatePriorityScore,
  classifyComplaintMock,
  DEPARTMENTS,
  detectDuplicateCluster,
  verifyEvidenceMock,
} from "./grievanceAI";
import type {
  CitizenReport,
  Grievance,
  GrievanceCategory,
  GrievanceStatus,
} from "./grievanceTypes";

const STORAGE_KEY = "infrapath.grievances.v1";

function hoursAgo(h: number): string {
  return new Date(Date.now() - h * 3600_000).toISOString();
}
function hoursFromNow(h: number): string {
  return new Date(Date.now() + h * 3600_000).toISOString();
}

function buildSeedGrievances(): Grievance[] {
  const g1Ev = verifyEvidenceMock(
    { name: "pumpwell-drain-blockage.jpg", type: "image/jpeg", sizeBytes: 184_000, width: 1280, height: 960, hash: "hash-drain-01" },
    "Drainage",
    [],
  );
  const g1: Grievance = {
    id: "GRV-2041",
    clusterId: "CLU-101",
    title: "Stormwater drain blocked near Pumpwell Circle",
    description: "Heavy silt and plastic debris blocking culvert grate causing waterlogging across two lanes.",
    category: "Drainage",
    aiClassification: classifyComplaintMock(
      "Stormwater drain blocked near Pumpwell Circle",
      "Heavy silt and plastic debris blocking culvert grate causing waterlogging across two lanes.",
    ),
    manualCategoryOverride: false,
    locationName: "Pumpwell Junction, NH-66",
    zone: "Kankanady",
    lonlat: [74.8654, 12.8698],
    locationImportanceLabel: "Arterial flood-prone junction",
    locationImportanceScore: 5,
    severityRating: 4,
    affectedCitizens: 2,
    status: "In Progress",
    department: DEPARTMENTS.Drainage.name,
    assignedOfficer: "V. Kamath (Drainage Engineer)",
    createdAt: hoursAgo(42),
    updatedAt: hoursAgo(4),
    deadlineAt: hoursAgo(6),
    escalated: true,
    escalationReason: "SLA deadline exceeded by 6h during active monsoon warning.",
    priority: calculatePriorityScore({
      severityRating: 4,
      affectedCitizens: 2,
      locationImportanceScore: 5,
      locationImportanceLabel: "Arterial flood-prone junction",
      ageHours: 42,
      evidenceConfidence: g1Ev.confidence,
    }),
    reports: [
      {
        reportId: "RPT-901",
        citizenName: "Ananya Shetty",
        submittedAt: hoursAgo(42),
        description: "Water backing up onto the bus stop approach after morning rain.",
        lonlat: [74.8654, 12.8698],
        gpsAccuracyM: 8,
        photoUrl: "/sample/blocked-drain.jpg",
        photoHash: "hash-drain-01",
        evidence: g1Ev,
      },
      {
        reportId: "RPT-904",
        citizenName: "Karthik Rao",
        submittedAt: hoursAgo(28),
        description: "Culvert still choked, ankle-deep water near Pumpwell medical store.",
        lonlat: [74.8656, 12.8699],
        gpsAccuracyM: 11,
        evidence: verifyEvidenceMock(null, "Drainage", []),
      },
    ],
    beforePhotoUrl: "/sample/blocked-drain.jpg",
    history: [
      { id: "h1", timestamp: hoursAgo(42), actor: "AI Triage (Simulated)", action: "Classified as Drainage (93% confidence)", status: "Submitted" },
      { id: "h2", timestamp: hoursAgo(41), actor: "Duplicate Engine", action: "Created cluster CLU-101" },
      { id: "h3", timestamp: hoursAgo(28), actor: "Duplicate Engine", action: "Merged corroborating report RPT-904 (affected citizens: 2)" },
      { id: "h4", timestamp: hoursAgo(20), actor: "Control Desk", action: "Assigned to V. Kamath (Drainage Engineer)", status: "Assigned" },
      { id: "h5", timestamp: hoursAgo(4), actor: "V. Kamath", action: "Desilting crew dispatched to Pumpwell", status: "In Progress" },
      { id: "h6", timestamp: hoursAgo(1), actor: "SLA Monitor", action: "Escalated: resolution deadline passed (+6h overdue)" },
    ],
  };

  const g2Ev = verifyEvidenceMock(
    { name: "bejai-water-pipe-leak.png", type: "image/png", sizeBytes: 310_000, width: 1024, height: 768, hash: "hash-water-02" },
    "Water Supply",
    ["hash-drain-01"],
  );
  const g2: Grievance = {
    id: "GRV-2042",
    clusterId: "CLU-102",
    title: "Mainline water pipe burst near Bejai Market",
    description: "Continuous potable water gushing from cracked 150mm distribution pipe beside footpath.",
    category: "Water Supply",
    aiClassification: classifyComplaintMock(
      "Mainline water pipe burst near Bejai Market",
      "Continuous potable water gushing from cracked 150mm distribution pipe beside footpath.",
    ),
    manualCategoryOverride: false,
    locationName: "Bejai Main Road",
    zone: "Bejai",
    lonlat: [74.8432, 12.8889],
    locationImportanceLabel: "Commercial market & clinic corridor",
    locationImportanceScore: 4,
    severityRating: 5,
    affectedCitizens: 1,
    status: "Assigned",
    department: DEPARTMENTS["Water Supply"].name,
    assignedOfficer: "N. Hegde (Water Works Eng.)",
    createdAt: hoursAgo(18),
    updatedAt: hoursAgo(10),
    deadlineAt: hoursFromNow(6),
    escalated: false,
    priority: calculatePriorityScore({
      severityRating: 5,
      affectedCitizens: 1,
      locationImportanceScore: 4,
      locationImportanceLabel: "Commercial market & clinic corridor",
      ageHours: 18,
      evidenceConfidence: g2Ev.confidence,
    }),
    reports: [
      {
        reportId: "RPT-908",
        citizenName: "Prashanth Alva",
        submittedAt: hoursAgo(18),
        description: "Clean drinking water wasting for hours; low pressure in nearby apartments.",
        lonlat: [74.8432, 12.8889],
        gpsAccuracyM: 6,
        photoHash: "hash-water-02",
        evidence: g2Ev,
      },
    ],
    history: [
      { id: "h21", timestamp: hoursAgo(18), actor: "AI Triage (Simulated)", action: "Classified as Water Supply (93% confidence)", status: "Submitted" },
      { id: "h22", timestamp: hoursAgo(10), actor: "Control Desk", action: "Assigned to N. Hegde (Water Works Eng.)", status: "Assigned" },
    ],
  };

  const g3Ev = verifyEvidenceMock(
    { name: "kadri-park-streetlight.jpg", type: "image/jpeg", sizeBytes: 142_000, width: 960, height: 720, hash: "hash-light-03" },
    "Streetlights",
    ["hash-drain-01", "hash-water-02"],
  );
  const g3: Grievance = {
    id: "GRV-2043",
    clusterId: "CLU-103",
    title: "Four consecutive streetlights out along Kadri Park Road",
    description: "Entire stretch near school gate is dark after 6:30 PM creating pedestrian safety risk.",
    category: "Streetlights",
    aiClassification: classifyComplaintMock(
      "Four consecutive streetlights out along Kadri Park Road",
      "Entire stretch near school gate is dark after 6:30 PM creating pedestrian safety risk.",
    ),
    manualCategoryOverride: false,
    locationName: "Kadri Park South Gate",
    zone: "Kadri",
    lonlat: [74.8548, 12.8895],
    locationImportanceLabel: "School & park pedestrian zone",
    locationImportanceScore: 4,
    severityRating: 3,
    affectedCitizens: 1,
    status: "Under Review",
    department: DEPARTMENTS.Streetlights.name,
    assignedOfficer: null,
    createdAt: hoursAgo(14),
    updatedAt: hoursAgo(12),
    deadlineAt: hoursFromNow(22),
    escalated: false,
    priority: calculatePriorityScore({
      severityRating: 3,
      affectedCitizens: 1,
      locationImportanceScore: 4,
      locationImportanceLabel: "School & park pedestrian zone",
      ageHours: 14,
      evidenceConfidence: g3Ev.confidence,
    }),
    reports: [
      {
        reportId: "RPT-911",
        citizenName: "Meera Nayak",
        submittedAt: hoursAgo(14),
        description: "Poles #KDR-14 through #KDR-17 not turning on since Tuesday.",
        lonlat: [74.8548, 12.8895],
        gpsAccuracyM: 9,
        photoHash: "hash-light-03",
        evidence: g3Ev,
      },
    ],
    history: [
      { id: "h31", timestamp: hoursAgo(14), actor: "AI Triage (Simulated)", action: "Classified as Streetlights (86% confidence)", status: "Submitted" },
      { id: "h32", timestamp: hoursAgo(12), actor: "AI Triage (Simulated)", action: "Moved to Under Review for officer assignment", status: "Under Review" },
    ],
  };

  const g4Ev = verifyEvidenceMock(
    { name: "urwa-garbage-dump.jpg", type: "image/jpeg", sizeBytes: 198_000, width: 1200, height: 900, hash: "hash-garbage-04" },
    "Garbage",
    ["hash-drain-01", "hash-water-02", "hash-light-03"],
  );
  const g4: Grievance = {
    id: "GRV-2044",
    clusterId: "CLU-104",
    title: "Overflowing community waste bin at Urwa Market",
    description: "Uncollected mixed garbage spilling onto carriageway near bus bay.",
    category: "Garbage",
    aiClassification: classifyComplaintMock(
      "Overflowing community waste bin at Urwa Market",
      "Uncollected mixed garbage spilling onto carriageway near bus bay.",
    ),
    manualCategoryOverride: false,
    locationName: "Urwa Market Bus Bay",
    zone: "Urwa",
    lonlat: [74.8351, 12.8934],
    locationImportanceLabel: "Transit stop & market",
    locationImportanceScore: 3,
    severityRating: 3,
    affectedCitizens: 1,
    status: "Resolved",
    department: DEPARTMENTS.Garbage.name,
    assignedOfficer: "A. Nair (Sanitation Officer)",
    createdAt: hoursAgo(36),
    updatedAt: hoursAgo(8),
    deadlineAt: hoursAgo(12),
    escalated: false,
    priority: calculatePriorityScore({
      severityRating: 3,
      affectedCitizens: 1,
      locationImportanceScore: 3,
      locationImportanceLabel: "Transit stop & market",
      ageHours: 28,
      evidenceConfidence: g4Ev.confidence,
    }),
    reports: [
      {
        reportId: "RPT-892",
        citizenName: "Deepak Kamath",
        submittedAt: hoursAgo(36),
        description: "Bin overflowing for 2 days, stray dogs scattering waste.",
        lonlat: [74.8351, 12.8934],
        gpsAccuracyM: 7,
        photoHash: "hash-garbage-04",
        evidence: g4Ev,
      },
    ],
    beforePhotoUrl: "/sample/blocked-drain.jpg",
    afterPhotoUrl: "/sample/blocked-drain.jpg",
    afterPhotoNote: "Area cleared, bin emptied and sanitized by morning compactor shift.",
    history: [
      { id: "h41", timestamp: hoursAgo(36), actor: "AI Triage (Simulated)", action: "Classified as Garbage (93% confidence)", status: "Submitted" },
      { id: "h42", timestamp: hoursAgo(30), actor: "Control Desk", action: "Assigned to A. Nair (Sanitation Officer)", status: "Assigned" },
      { id: "h43", timestamp: hoursAgo(14), actor: "A. Nair", action: "Sanitation crew on site", status: "In Progress" },
      { id: "h44", timestamp: hoursAgo(8), actor: "A. Nair", action: "After-repair photo uploaded; bin cleared and sanitized", status: "Resolved" },
    ],
  };

  const g5Ev = verifyEvidenceMock(
    { name: "hampankatta-wire-hazard.jpg", type: "image/jpeg", sizeBytes: 156_000, width: 1080, height: 810, hash: "hash-safety-05" },
    "Public Safety",
    [],
  );
  const g5: Grievance = {
    id: "GRV-2045",
    clusterId: "CLU-105",
    title: "Low-hanging snapped cable hazard near Wenlock Hospital gate",
    description: "Exposed overhead cable dangling at head height across pedestrian crossing.",
    category: "Public Safety",
    aiClassification: classifyComplaintMock(
      "Low-hanging snapped cable hazard near Wenlock Hospital gate",
      "Exposed overhead cable dangling at head height across pedestrian crossing.",
    ),
    manualCategoryOverride: false,
    locationName: "Hampankatta / Wenlock Gate",
    zone: "Hampankatta",
    lonlat: [74.8424, 12.8685],
    locationImportanceLabel: "District hospital emergency access",
    locationImportanceScore: 5,
    severityRating: 5,
    affectedCitizens: 1,
    status: "Submitted",
    department: DEPARTMENTS["Public Safety"].name,
    assignedOfficer: null,
    createdAt: hoursAgo(16),
    updatedAt: hoursAgo(16),
    deadlineAt: hoursAgo(4),
    escalated: true,
    escalationReason: "Critical hospital-zone safety hazard breached 12h SLA without assignment.",
    priority: calculatePriorityScore({
      severityRating: 5,
      affectedCitizens: 1,
      locationImportanceScore: 5,
      locationImportanceLabel: "District hospital emergency access",
      ageHours: 16,
      evidenceConfidence: g5Ev.confidence,
    }),
    reports: [
      {
        reportId: "RPT-915",
        citizenName: "Dr. Suresh Pai",
        submittedAt: hoursAgo(16),
        description: "Ambulance and pedestrian crossing obstructed by hanging cable.",
        lonlat: [74.8424, 12.8685],
        gpsAccuracyM: 5,
        photoHash: "hash-safety-05",
        evidence: g5Ev,
      },
    ],
    history: [
      { id: "h51", timestamp: hoursAgo(16), actor: "AI Triage (Simulated)", action: "Classified as Public Safety (93% confidence)", status: "Submitted" },
      { id: "h52", timestamp: hoursAgo(4), actor: "SLA Monitor", action: "Escalated: 12h hospital-zone SLA breached" },
    ],
  };

  return [g1, g5, g2, g3, g4];
}

function loadInitial(): Grievance[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Grievance[];
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    /* ignore storage errors */
  }
  return buildSeedGrievances();
}

function persist(list: Grievance[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    /* ignore storage quota errors */
  }
}

export interface SubmitComplaintInput {
  citizenName: string;
  title: string;
  description: string;
  category: GrievanceCategory;
  manualOverride: boolean;
  locationName: string;
  zone: string;
  lonlat: [number, number];
  gpsAccuracyM: number;
  locationImportanceLabel: string;
  locationImportanceScore: number;
  severityRating: number;
  photoUrl?: string;
  fileInput: { name: string; type: string; sizeBytes: number; width?: number; height?: number; hash?: string } | null;
}

export interface SubmitComplaintOutcome {
  grievance: Grievance;
  clusteredIntoExisting: boolean;
  reportId: string;
}

interface GrievanceStore {
  grievances: Grievance[];
  demoStep: number; // 0..10 for the 3-citizen pothole demo
  demoGrievanceId: string | null;
  submitComplaint: (input: SubmitComplaintInput) => SubmitComplaintOutcome;
  updateStatus: (id: string, status: GrievanceStatus, actor: string, note?: string) => void;
  assignComplaint: (id: string, department: string, officer: string | null, actor: string) => void;
  uploadAfterPhoto: (id: string, photoUrl: string, note: string, actor: string, markResolved?: boolean) => void;
  advanceThreeCitizenDemo: () => { step: number; label: string; grievanceId: string | null };
  resetDemoAndData: () => void;
}

export const DEMO_STEPS: string[] = [
  "Citizen 1 (Rohan) submits pothole complaint at Jyoti Circle",
  "Citizen 2 (Priya) reports the same pothole 18 m away -> Clustered",
  "Citizen 3 (Vikram) reports the same pothole 12 m away -> Priority boosted",
  "Assigned to Roads & Highways Department (R. Kulkarni)",
  "Admin updates status to In Progress",
  "Admin uploads after-repair photograph -> Status becomes Resolved",
];

// Lightweight SVG data URLs so before/after photos render reliably offline & in demo mode
const MOCK_POTHOLE_BEFORE =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 640 400"><rect width="640" height="400" fill="#4A4842"/><rect y="280" width="640" height="120" fill="#3B3934"/><ellipse cx="320" cy="230" rx="145" ry="62" fill="#1A1A17" stroke="#8C1D18" stroke-width="4"/><ellipse cx="320" cy="238" rx="115" ry="42" fill="#2E2C27"/><text x="24" y="42" fill="#FAF8F4" font-family="sans-serif" font-size="20" font-weight="600">BEFORE REPAIR — Jyoti Circle Pothole</text><text x="24" y="70" fill="#E9C98B" font-family="monospace" font-size="14">12.8732 N, 74.8481 E · Deep asphalt crater</text></svg>`,
  );

const MOCK_POTHOLE_AFTER =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 640 400"><rect width="640" height="400" fill="#4A4842"/><rect y="280" width="640" height="120" fill="#3B3934"/><rect x="150" y="160" width="340" height="135" rx="12" fill="#2E2C27" stroke="#2F6B4A" stroke-width="4"/><text x="24" y="42" fill="#FAF8F4" font-family="sans-serif" font-size="20" font-weight="600">AFTER REPAIR — Resurfaced &amp; Compacted</text><text x="24" y="70" fill="#A7E3C0" font-family="monospace" font-size="14">Hot-mix asphalt patch · Verified by Roads Dept</text></svg>`,
  );

export const useGrievanceStore = create<GrievanceStore>((set, get) => ({
  grievances: loadInitial(),
  demoStep: 0,
  demoGrievanceId: null,

  submitComplaint: (input) => {
    const existing = get().grievances;
    const existingHashes = existing.flatMap((g) => g.reports.map((r) => r.photoHash).filter(Boolean) as string[]);
    const ai = classifyComplaintMock(input.title, input.description);
    const evidence = verifyEvidenceMock(input.fileInput, input.category, existingHashes);
    const reportId = `RPT-${Math.floor(1000 + Math.random() * 9000)}`;
    const now = new Date().toISOString();

    const newReport: CitizenReport = {
      reportId,
      citizenName: input.citizenName.trim() || "Anonymous Citizen",
      submittedAt: now,
      description: input.description,
      lonlat: input.lonlat,
      gpsAccuracyM: input.gpsAccuracyM,
      photoUrl: input.photoUrl,
      photoHash: evidence.imageHash,
      evidence,
    };

    const dup = detectDuplicateCluster(
      {
        title: input.title,
        description: input.description,
        category: input.category,
        lonlat: input.lonlat,
      },
      existing,
    );

    if (dup) {
      const target = dup.matchedGrievance;
      const updatedReports = [...target.reports, newReport];
      const newAffected = target.affectedCitizens + 1;
      const ageHours = Math.max(0, (Date.now() - new Date(target.createdAt).getTime()) / 3600_000);
      const bestEvidenceConf = Math.max(...updatedReports.map((r) => r.evidence.confidence));
      const newPriority = calculatePriorityScore({
        severityRating: target.severityRating,
        affectedCitizens: newAffected,
        locationImportanceScore: target.locationImportanceScore,
        locationImportanceLabel: target.locationImportanceLabel,
        ageHours,
        evidenceConfidence: bestEvidenceConf,
      });

      const updated: Grievance = {
        ...target,
        affectedCitizens: newAffected,
        updatedAt: now,
        priority: newPriority,
        reports: updatedReports,
        beforePhotoUrl: target.beforePhotoUrl ?? input.photoUrl,
        history: [
          ...target.history,
          {
            id: `h-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            timestamp: now,
            actor: "Duplicate Engine",
            action: `Clustered ${reportId} (${newReport.citizenName}, ${dup.distanceMeters} m away) -> ${newAffected} affected citizens; priority ${target.priority.score} -> ${newPriority.score}`,
          },
        ],
      };

      const nextList = existing.map((g) => (g.id === target.id ? updated : g));
      persist(nextList);
      set({ grievances: nextList });
      return { grievance: updated, clusteredIntoExisting: true, reportId };
    }

    const dept = DEPARTMENTS[input.category];
    const id = `GRV-${Math.floor(2100 + Math.random() * 899)}`;
    const clusterId = `CLU-${Math.floor(200 + Math.random() * 799)}`;
    const priority = calculatePriorityScore({
      severityRating: input.severityRating,
      affectedCitizens: 1,
      locationImportanceScore: input.locationImportanceScore,
      locationImportanceLabel: input.locationImportanceLabel,
      ageHours: 0,
      evidenceConfidence: evidence.confidence,
    });

    const created: Grievance = {
      id,
      clusterId,
      title: input.title,
      description: input.description,
      category: input.category,
      aiClassification: ai,
      manualCategoryOverride: input.manualOverride,
      locationName: input.locationName,
      zone: input.zone,
      lonlat: input.lonlat,
      locationImportanceLabel: input.locationImportanceLabel,
      locationImportanceScore: input.locationImportanceScore,
      severityRating: input.severityRating,
      affectedCitizens: 1,
      status: "Submitted",
      department: dept.name,
      assignedOfficer: null,
      createdAt: now,
      updatedAt: now,
      deadlineAt: hoursFromNow(dept.slaHours),
      escalated: false,
      priority,
      reports: [newReport],
      beforePhotoUrl: input.photoUrl,
      history: [
        {
          id: `h-${Date.now()}-1`,
          timestamp: now,
          actor: "AI Triage (Simulated)",
          action: `Classified as ${ai.predictedCategory} (${Math.round(ai.confidence * 100)}% confidence)${input.manualOverride ? ` -> manually overridden to ${input.category}` : ""}`,
          status: "Submitted",
        },
        {
          id: `h-${Date.now()}-2`,
          timestamp: now,
          actor: "Duplicate Engine",
          action: `Opened cluster ${clusterId} with initial report ${reportId}`,
        },
      ],
    };

    const nextList = [created, ...existing];
    persist(nextList);
    set({ grievances: nextList });
    return { grievance: created, clusteredIntoExisting: false, reportId };
  },

  updateStatus: (id, status, actor, note) => {
    const now = new Date().toISOString();
    const nextList = get().grievances.map((g) => {
      if (g.id !== id) return g;
      const escalated = status === "Resolved" || status === "Rejected" ? false : g.escalated;
      return {
        ...g,
        status,
        escalated,
        updatedAt: now,
        history: [
          ...g.history,
          {
            id: `h-${Date.now()}`,
            timestamp: now,
            actor,
            action: `Status changed from ${g.status} to ${status}`,
            status,
            note,
          },
        ],
      };
    });
    persist(nextList);
    set({ grievances: nextList });
  },

  assignComplaint: (id, department, officer, actor) => {
    const now = new Date().toISOString();
    const nextList = get().grievances.map((g) => {
      if (g.id !== id) return g;
      const nextStatus: GrievanceStatus =
        g.status === "Submitted" || g.status === "Under Review" ? "Assigned" : g.status;
      return {
        ...g,
        department,
        assignedOfficer: officer,
        status: nextStatus,
        updatedAt: now,
        history: [
          ...g.history,
          {
            id: `h-${Date.now()}`,
            timestamp: now,
            actor,
            action: `Assigned to ${department}${officer ? ` (${officer})` : ""}`,
            status: nextStatus,
          },
        ],
      };
    });
    persist(nextList);
    set({ grievances: nextList });
  },

  uploadAfterPhoto: (id, photoUrl, note, actor, markResolved = true) => {
    const now = new Date().toISOString();
    const nextList = get().grievances.map((g) => {
      if (g.id !== id) return g;
      const nextStatus: GrievanceStatus = markResolved ? "Resolved" : g.status;
      return {
        ...g,
        afterPhotoUrl: photoUrl,
        afterPhotoNote: note,
        status: nextStatus,
        escalated: markResolved ? false : g.escalated,
        updatedAt: now,
        history: [
          ...g.history,
          {
            id: `h-${Date.now()}`,
            timestamp: now,
            actor,
            action: markResolved
              ? "Uploaded after-repair photograph and marked complaint Resolved"
              : "Uploaded after-repair photograph",
            status: nextStatus,
            note,
          },
        ],
      };
    });
    persist(nextList);
    set({ grievances: nextList });
  },

  advanceThreeCitizenDemo: () => {
    const { demoStep, demoGrievanceId, submitComplaint, assignComplaint, updateStatus, uploadAfterPhoto } = get();
    const stepIndex = demoStep;

    if (stepIndex === 0) {
      const res = submitComplaint({
        citizenName: "Rohan Prabhu",
        title: "Deep pothole near Jyoti Circle bus stop",
        description: "Large asphalt pothole on the main carriageway near Jyoti Circle causing two-wheelers to swerve.",
        category: "Roads",
        manualOverride: false,
        locationName: "Jyoti Circle (Ambedkar Circle)",
        zone: "Hampankatta",
        lonlat: [74.8481, 12.8732],
        gpsAccuracyM: 7,
        locationImportanceLabel: "Major city arterial junction",
        locationImportanceScore: 5,
        severityRating: 4,
        photoUrl: MOCK_POTHOLE_BEFORE,
        fileInput: {
          name: "jyoti-pothole-rohan.jpg",
          type: "image/jpeg",
          sizeBytes: 215_000,
          width: 1280,
          height: 960,
          hash: "demo-pothole-rohan",
        },
      });
      set({ demoStep: 1, demoGrievanceId: res.grievance.id });
      return { step: 1, label: DEMO_STEPS[0], grievanceId: res.grievance.id };
    }

    if (stepIndex === 1) {
      const res = submitComplaint({
        citizenName: "Priya D'Silva",
        title: "Dangerous road crater at Jyoti Circle",
        description: "Pothole on Jyoti Circle main road is getting wider after rain; dangerous for commuters.",
        category: "Roads",
        manualOverride: false,
        locationName: "Jyoti Circle",
        zone: "Hampankatta",
        lonlat: [74.84825, 12.87326], // ~18m away
        gpsAccuracyM: 9,
        locationImportanceLabel: "Major city arterial junction",
        locationImportanceScore: 5,
        severityRating: 4,
        photoUrl: MOCK_POTHOLE_BEFORE,
        fileInput: {
          name: "jyoti-crater-priya.jpg",
          type: "image/jpeg",
          sizeBytes: 194_000,
          width: 1024,
          height: 768,
          hash: "demo-pothole-priya",
        },
      });
      set({ demoStep: 2, demoGrievanceId: res.grievance.id });
      return { step: 2, label: DEMO_STEPS[1], grievanceId: res.grievance.id };
    }

    if (stepIndex === 2) {
      const res = submitComplaint({
        citizenName: "Vikram Shenoy",
        title: "Broken asphalt pothole Jyoti Junction",
        description: "Same pothole near Jyoti Circle junction damaged a scooter tire this morning.",
        category: "Roads",
        manualOverride: false,
        locationName: "Jyoti Circle Junction",
        zone: "Hampankatta",
        lonlat: [74.84802, 12.87316], // ~12m away
        gpsAccuracyM: 6,
        locationImportanceLabel: "Major city arterial junction",
        locationImportanceScore: 5,
        severityRating: 5,
        photoUrl: MOCK_POTHOLE_BEFORE,
        fileInput: {
          name: "jyoti-pothole-vikram.jpg",
          type: "image/jpeg",
          sizeBytes: 242_000,
          width: 1280,
          height: 960,
          hash: "demo-pothole-vikram",
        },
      });
      set({ demoStep: 3, demoGrievanceId: res.grievance.id });
      return { step: 3, label: DEMO_STEPS[2], grievanceId: res.grievance.id };
    }

    const targetId = demoGrievanceId ?? get().grievances[0]?.id;
    if (stepIndex === 3 && targetId) {
      assignComplaint(targetId, DEPARTMENTS.Roads.name, "R. Kulkarni (Exec. Engineer)", "Commissioner Desk");
      set({ demoStep: 4 });
      return { step: 4, label: DEMO_STEPS[3], grievanceId: targetId };
    }

    if (stepIndex === 4 && targetId) {
      updateStatus(targetId, "In Progress", "R. Kulkarni (Exec. Engineer)", "Patching crew & cold-mix tarmac mobilized to Jyoti Circle.");
      set({ demoStep: 5 });
      return { step: 5, label: DEMO_STEPS[4], grievanceId: targetId };
    }

    if (stepIndex === 5 && targetId) {
      uploadAfterPhoto(
        targetId,
        MOCK_POTHOLE_AFTER,
        "Pothole milled, filled with hot-mix asphalt, and compacted flush with road surface.",
        "R. Kulkarni (Exec. Engineer)",
        true,
      );
      set({ demoStep: 6 });
      return { step: 6, label: DEMO_STEPS[5], grievanceId: targetId };
    }

    return { step: demoStep, label: "Demo completed", grievanceId: targetId ?? null };
  },

  resetDemoAndData: () => {
    const seed = buildSeedGrievances();
    persist(seed);
    set({ grievances: seed, demoStep: 0, demoGrievanceId: null });
  },
}));
