import { create } from "zustand";
import { assessInfrastructureRisk, calculateMaintenancePriority } from "./infraAI";
import type {
  InfraAsset,
  InspectionResult,
  MaintenanceTask,
  MaintenanceTaskStatus,
} from "./infraTypes";

const STORAGE_KEY = "infrapath.infra-intelligence.v1";

function buildSeedAssets(): InfraAsset[] {
  const raw: Omit<InfraAsset, "risk">[] = [
    {
      id: "AST-RD-101",
      name: "Jyoti Circle — Hampankatta Arterial Segment",
      type: "Road",
      zone: "Hampankatta",
      hotspotCluster: "Hotspot A: Central Transit Corridor",
      lonlat: [74.8481, 12.8732],
      conditionScore: 34,
      trafficDaily: 24_500,
      populationAffected: 16_200,
      lastInspectionDays: 142,
      pastFailures: 3,
      lastMaintenanceNote: "Cold-mix patch applied 8 months ago; sub-base fatigue recurring.",
      historicalObservations: [
        { date: "2026-03-10", conditionScore: 62, note: "Post-monsoon surface survey" },
        { date: "2026-06-18", conditionScore: 49, note: "Edge cracking observed" },
        { date: "2026-09-25", conditionScore: 40, note: "Pothole cluster formed" },
        { date: "2026-11-20", conditionScore: 34, note: "Deep asphalt crater reported" },
      ],
      linkedGrievanceIds: ["GRV-2045"],
      citizenReportCount: 3,
      citizenEvidenceScore: 0.91,
      inspections: [],
    },
    {
      id: "AST-DR-204",
      name: "Pumpwell NH-66 Stormwater Culvert Reach",
      type: "Drain",
      zone: "Kankanady",
      hotspotCluster: "Hotspot B: Pumpwell Flood Basin",
      lonlat: [74.8654, 12.8698],
      conditionScore: 28,
      trafficDaily: 19_000,
      populationAffected: 14_800,
      lastInspectionDays: 165,
      pastFailures: 4,
      lastMaintenanceNote: "Desilted before previous monsoon; heavy siltation returned.",
      historicalObservations: [
        { date: "2026-04-05", conditionScore: 54, note: "Pre-monsoon desilting check" },
        { date: "2026-07-12", conditionScore: 38, note: "Partial blockage during heavy rain" },
        { date: "2026-10-15", conditionScore: 28, note: "Culvert grate obstructed" },
      ],
      linkedGrievanceIds: ["GRV-2041"],
      citizenReportCount: 2,
      citizenEvidenceScore: 0.89,
      inspections: [],
    },
    {
      id: "AST-RD-118",
      name: "Bejai Market — Kapikad Collector Road",
      type: "Road",
      zone: "Bejai",
      hotspotCluster: "Hotspot C: Bejai Commercial Belt",
      lonlat: [74.8432, 12.8889],
      conditionScore: 46,
      trafficDaily: 14_200,
      populationAffected: 11_400,
      lastInspectionDays: 95,
      pastFailures: 2,
      lastMaintenanceNote: "Resurfaced 22 months ago; longitudinal utility-cut cracks.",
      historicalObservations: [
        { date: "2026-08-01", conditionScore: 52, note: "Utility trench settlement" },
        { date: "2026-11-01", conditionScore: 46, note: "Alligator cracking near market" },
      ],
      linkedGrievanceIds: ["GRV-2042"],
      citizenReportCount: 1,
      citizenEvidenceScore: 0.84,
      inspections: [],
    },
    {
      id: "AST-SL-309",
      name: "Kadri Park South Gate Lighting Feeder",
      type: "Streetlight",
      zone: "Kadri",
      hotspotCluster: "Hotspot C: Bejai Commercial Belt",
      lonlat: [74.8548, 12.8895],
      conditionScore: 52,
      trafficDaily: 8_500,
      populationAffected: 7_600,
      lastInspectionDays: 120,
      pastFailures: 1,
      lastMaintenanceNote: "LED driver replacements completed on 2 poles last year.",
      historicalObservations: [
        { date: "2026-10-12", conditionScore: 52, note: "4 poles offline reported" },
      ],
      linkedGrievanceIds: ["GRV-2043"],
      citizenReportCount: 1,
      citizenEvidenceScore: 0.86,
      inspections: [],
    },
    {
      id: "AST-BR-402",
      name: "Kottara Chowki Pedestrian Overpass & Approach",
      type: "Bridge",
      zone: "Kottara",
      hotspotCluster: "Hotspot B: Pumpwell Flood Basin",
      lonlat: [74.8384, 12.9041],
      conditionScore: 64,
      trafficDaily: 17_800,
      populationAffected: 12_500,
      lastInspectionDays: 75,
      pastFailures: 1,
      lastMaintenanceNote: "Expansion joint sealed 14 months ago.",
      historicalObservations: [
        { date: "2026-02-15", conditionScore: 76, note: "Annual structural audit" },
        { date: "2026-06-20", conditionScore: 70, note: "Minor surface spalling" },
        { date: "2026-10-28", conditionScore: 64, note: "Approach pavement raveling" },
      ],
      linkedGrievanceIds: [],
      citizenReportCount: 0,
      citizenEvidenceScore: 0.4,
      inspections: [],
    },
    {
      id: "AST-RD-127",
      name: "Urwa Market Bus Bay Carriageway",
      type: "Road",
      zone: "Urwa",
      hotspotCluster: "Hotspot A: Central Transit Corridor",
      lonlat: [74.8351, 12.8934],
      conditionScore: 72,
      trafficDaily: 9_600,
      populationAffected: 6_200,
      lastInspectionDays: 45,
      pastFailures: 0,
      lastMaintenanceNote: "Routine patching completed last quarter.",
      historicalObservations: [
        { date: "2026-10-01", conditionScore: 72, note: "Minor edge wear only" },
      ],
      linkedGrievanceIds: ["GRV-2044"],
      citizenReportCount: 1,
      citizenEvidenceScore: 0.8,
      inspections: [],
    },
  ];

  return raw.map((a) => ({
    ...a,
    risk: assessInfrastructureRisk({
      conditionScore: a.conditionScore,
      trafficDaily: a.trafficDaily,
      pastFailures: a.pastFailures,
      citizenReportCount: a.citizenReportCount,
      historicalObservations: a.historicalObservations,
    }),
  }));
}

function buildSeedTasks(assets: InfraAsset[]): MaintenanceTask[] {
  const byId = Object.fromEntries(assets.map((a) => [a.id, a]));
  const specs: {
    id: string;
    assetId: string;
    title: string;
    recommendedAction: string;
    department: string;
    assignedOfficer: string | null;
    status: MaintenanceTaskStatus;
    estimatedCostInr: number;
    estimatedDays: number;
    damageSeverity: number;
    publicSafetyRisk: number;
    scheduledWindow: string;
  }[] = [
    {
      id: "TSK-501",
      assetId: "AST-RD-101",
      title: "Mill & hot-mix resurface Jyoti Circle pothole cluster",
      recommendedAction: "Full-depth asphalt patch (45 m²) + tack coat sealing",
      department: "Roads & Highways Department",
      assignedOfficer: "R. Kulkarni (Exec. Engineer)",
      status: "Assigned",
      estimatedCostInr: 420_000,
      estimatedDays: 2,
      damageSeverity: 5,
      publicSafetyRisk: 5,
      scheduledWindow: "Week 1 (Immediate)",
    },
    {
      id: "TSK-502",
      assetId: "AST-DR-204",
      title: "Pumpwell NH-66 culvert desilting & grate replacement",
      recommendedAction: "Jet-vac desilting + heavy-duty cast-iron storm grate",
      department: "Stormwater & Drainage Division",
      assignedOfficer: "V. Kamath (Drainage Engineer)",
      status: "In Progress",
      estimatedCostInr: 360_000,
      estimatedDays: 2,
      damageSeverity: 5,
      publicSafetyRisk: 4,
      scheduledWindow: "Week 1 (Immediate)",
    },
    {
      id: "TSK-503",
      assetId: "AST-RD-118",
      title: "Bejai Market utility-cut crack sealing & overlay",
      recommendedAction: "Bitumen emulsion crack seal + 40mm micro-surfacing",
      department: "Roads & Highways Department",
      assignedOfficer: null,
      status: "Detected",
      estimatedCostInr: 580_000,
      estimatedDays: 3,
      damageSeverity: 4,
      publicSafetyRisk: 3,
      scheduledWindow: "Week 2",
    },
    {
      id: "TSK-504",
      assetId: "AST-SL-309",
      title: "Restore 4 streetlight poles at Kadri Park South Gate",
      recommendedAction: "Replace underground feeder cable fault + 4 LED drivers",
      department: "Civic Electrical & Lighting Cell",
      assignedOfficer: null,
      status: "Detected",
      estimatedCostInr: 145_000,
      estimatedDays: 1,
      damageSeverity: 3,
      publicSafetyRisk: 4,
      scheduledWindow: "Week 1–2",
    },
    {
      id: "TSK-505",
      assetId: "AST-BR-402",
      title: "Kottara Chowki approach spalling & joint maintenance",
      recommendedAction: "Polymer-modified mortar repair + joint resealing",
      department: "Roads & Highways Department",
      assignedOfficer: null,
      status: "Detected",
      estimatedCostInr: 790_000,
      estimatedDays: 4,
      damageSeverity: 3,
      publicSafetyRisk: 3,
      scheduledWindow: "Week 3",
    },
    {
      id: "TSK-506",
      assetId: "AST-RD-127",
      title: "Urwa bus bay edge-break preventative sealing",
      recommendedAction: "Localized cold-mix edge repair",
      department: "Roads & Highways Department",
      assignedOfficer: "S. Shetty (Asst. Engineer)",
      status: "Resolved",
      estimatedCostInr: 120_000,
      estimatedDays: 1,
      damageSeverity: 2,
      publicSafetyRisk: 2,
      scheduledWindow: "Completed",
    },
  ];

  const now = new Date().toISOString();
  return specs.map((sp) => {
    const asset = byId[sp.assetId];
    return {
      ...sp,
      assetName: asset.name,
      assetType: asset.type,
      zone: asset.zone,
      hotspotCluster: asset.hotspotCluster,
      priority: calculateMaintenancePriority({
        damageSeverity: sp.damageSeverity,
        publicSafetyRisk: sp.publicSafetyRisk,
        trafficDaily: asset.trafficDaily,
        populationAffected: asset.populationAffected,
        citizenEvidenceScore: asset.citizenEvidenceScore,
        citizenReportCount: asset.citizenReportCount,
        lastInspectionDays: asset.lastInspectionDays,
      }),
      createdAt: now,
      updatedAt: now,
    };
  });
}

function loadState(): { assets: InfraAsset[]; tasks: MaintenanceTask[] } {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { assets: InfraAsset[]; tasks: MaintenanceTask[] };
      if (Array.isArray(parsed.assets) && Array.isArray(parsed.tasks) && parsed.assets.length > 0) {
        return parsed;
      }
    }
  } catch {
    /* ignore */
  }
  const assets = buildSeedAssets();
  const tasks = buildSeedTasks(assets);
  return { assets, tasks };
}

function saveState(assets: InfraAsset[], tasks: MaintenanceTask[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ assets, tasks }));
  } catch {
    /* ignore */
  }
}

interface InfraStore {
  assets: InfraAsset[];
  tasks: MaintenanceTask[];
  attachInspectionToAsset: (assetId: string, inspection: InspectionResult) => { updatedAsset: InfraAsset; taskId: string };
  contributeCitizenReportToAsset: (
    assetId: string,
    grievanceId: string,
    addedPopulation: number,
    evidenceScore: number,
  ) => void;
  updateTaskCost: (taskId: string, costInr: number) => void;
  updateTaskLifecycle: (taskId: string, status: MaintenanceTaskStatus, officer?: string | null) => void;
  resetInfraData: () => void;
}

const initial = loadState();

export const useInfraStore = create<InfraStore>((set, get) => ({
  assets: initial.assets,
  tasks: initial.tasks,

  attachInspectionToAsset: (assetId, inspection) => {
    const now = new Date().toISOString();
    const { assets, tasks } = get();
    let updatedAsset!: InfraAsset;

    const nextAssets = assets.map((a) => {
      if (a.id !== assetId) return a;
      const conditionPenalty = inspection.overallSeverity >= 4 ? 8 : 4;
      const newCondition = Math.max(12, a.conditionScore - conditionPenalty);
      const newObs = [
        ...a.historicalObservations,
        {
          date: now.slice(0, 10),
          conditionScore: newCondition,
          note: `${inspection.summary} (${inspection.modelMode})`,
        },
      ];
      const newEvidence = Math.max(a.citizenEvidenceScore, inspection.overallConfidence);
      const newRisk = assessInfrastructureRisk({
        conditionScore: newCondition,
        trafficDaily: a.trafficDaily,
        pastFailures: a.pastFailures,
        citizenReportCount: a.citizenReportCount,
        historicalObservations: newObs,
      });

      updatedAsset = {
        ...a,
        conditionScore: newCondition,
        lastInspectionDays: 0,
        citizenEvidenceScore: Number(newEvidence.toFixed(2)),
        historicalObservations: newObs,
        inspections: [inspection, ...a.inspections],
        risk: newRisk,
      };
      return updatedAsset;
    });

    const existingTask = tasks.find((t) => t.assetId === assetId && t.status !== "Resolved");
    let taskId = existingTask?.id ?? `TSK-${Math.floor(510 + Math.random() * 480)}`;
    let nextTasks: MaintenanceTask[];

    if (existingTask) {
      nextTasks = tasks.map((t) => {
        if (t.id !== existingTask.id) return t;
        const sev = Math.max(t.damageSeverity, inspection.overallSeverity);
        return {
          ...t,
          damageSeverity: sev,
          updatedAt: now,
          priority: calculateMaintenancePriority({
            damageSeverity: sev,
            publicSafetyRisk: t.publicSafetyRisk,
            trafficDaily: updatedAsset.trafficDaily,
            populationAffected: updatedAsset.populationAffected,
            citizenEvidenceScore: updatedAsset.citizenEvidenceScore,
            citizenReportCount: updatedAsset.citizenReportCount,
            lastInspectionDays: 0,
          }),
        };
      });
    } else {
      const newTask: MaintenanceTask = {
        id: taskId,
        assetId: updatedAsset.id,
        assetName: updatedAsset.name,
        assetType: updatedAsset.type,
        zone: updatedAsset.zone,
        hotspotCluster: updatedAsset.hotspotCluster,
        title: `Repair ${inspection.detections[0]?.label ?? "surface damage"} on ${updatedAsset.name}`,
        recommendedAction: "Inspect & execute targeted pavement rehabilitation",
        department: "Roads & Highways Department",
        assignedOfficer: null,
        status: "Detected",
        estimatedCostInr: inspection.overallSeverity >= 4 ? 380_000 : 210_000,
        estimatedDays: 2,
        damageSeverity: inspection.overallSeverity,
        publicSafetyRisk: inspection.overallSeverity,
        priority: calculateMaintenancePriority({
          damageSeverity: inspection.overallSeverity,
          publicSafetyRisk: inspection.overallSeverity,
          trafficDaily: updatedAsset.trafficDaily,
          populationAffected: updatedAsset.populationAffected,
          citizenEvidenceScore: updatedAsset.citizenEvidenceScore,
          citizenReportCount: updatedAsset.citizenReportCount,
          lastInspectionDays: 0,
        }),
        createdAt: now,
        updatedAt: now,
        scheduledWindow: "Week 1",
      };
      nextTasks = [newTask, ...tasks];
    }

    saveState(nextAssets, nextTasks);
    set({ assets: nextAssets, tasks: nextTasks });
    return { updatedAsset, taskId };
  },

  contributeCitizenReportToAsset: (assetId, grievanceId, addedPopulation, evidenceScore) => {
    const now = new Date().toISOString();
    const { assets, tasks } = get();
    let targetAsset: InfraAsset | null = null;

    const nextAssets = assets.map((a) => {
      if (a.id !== assetId) return a;
      const linked = a.linkedGrievanceIds.includes(grievanceId)
        ? a.linkedGrievanceIds
        : [...a.linkedGrievanceIds, grievanceId];
      const newReports = a.citizenReportCount + 1;
      const newPop = a.populationAffected + addedPopulation;
      const newEv = Math.max(a.citizenEvidenceScore, evidenceScore);
      const newRisk = assessInfrastructureRisk({
        conditionScore: a.conditionScore,
        trafficDaily: a.trafficDaily,
        pastFailures: a.pastFailures,
        citizenReportCount: newReports,
        historicalObservations: a.historicalObservations,
      });
      targetAsset = {
        ...a,
        linkedGrievanceIds: linked,
        citizenReportCount: newReports,
        populationAffected: newPop,
        citizenEvidenceScore: Number(newEv.toFixed(2)),
        risk: newRisk,
      };
      return targetAsset;
    });

    if (!targetAsset) return;
    const assetRef = targetAsset as InfraAsset;

    const nextTasks = tasks.map((t) => {
      if (t.assetId !== assetId || t.status === "Resolved") return t;
      return {
        ...t,
        updatedAt: now,
        priority: calculateMaintenancePriority({
          damageSeverity: t.damageSeverity,
          publicSafetyRisk: t.publicSafetyRisk,
          trafficDaily: assetRef.trafficDaily,
          populationAffected: assetRef.populationAffected,
          citizenEvidenceScore: assetRef.citizenEvidenceScore,
          citizenReportCount: assetRef.citizenReportCount,
          lastInspectionDays: assetRef.lastInspectionDays,
        }),
      };
    });

    saveState(nextAssets, nextTasks);
    set({ assets: nextAssets, tasks: nextTasks });
  },

  updateTaskCost: (taskId, costInr) => {
    const nextTasks = get().tasks.map((t) =>
      t.id === taskId ? { ...t, estimatedCostInr: Math.max(10_000, costInr), updatedAt: new Date().toISOString() } : t,
    );
    saveState(get().assets, nextTasks);
    set({ tasks: nextTasks });
  },

  updateTaskLifecycle: (taskId, status, officer) => {
    const now = new Date().toISOString();
    const nextTasks = get().tasks.map((t) => {
      if (t.id !== taskId) return t;
      return {
        ...t,
        status,
        assignedOfficer: officer !== undefined ? officer : t.assignedOfficer,
        scheduledWindow: status === "Resolved" ? "Completed" : t.scheduledWindow,
        updatedAt: now,
      };
    });
    saveState(get().assets, nextTasks);
    set({ tasks: nextTasks });
  },

  resetInfraData: () => {
    const assets = buildSeedAssets();
    const tasks = buildSeedTasks(assets);
    saveState(assets, tasks);
    set({ assets, tasks });
  },
}));
