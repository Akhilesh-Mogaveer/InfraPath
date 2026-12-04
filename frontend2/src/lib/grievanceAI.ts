import type {
  AIClassificationResult,
  DepartmentInfo,
  EvidenceVerificationResult,
  Grievance,
  GrievanceCategory,
  PriorityAssessment,
  PriorityFactorBreakdown,
  PriorityTier,
} from "./grievanceTypes";

export const GRIEVANCE_CATEGORIES: GrievanceCategory[] = [
  "Roads",
  "Garbage",
  "Drainage",
  "Water Supply",
  "Streetlights",
  "Public Safety",
];

export const DEPARTMENTS: Record<GrievanceCategory, DepartmentInfo> = {
  Roads: {
    id: "dept-roads",
    name: "Roads & Highways Department",
    slaHours: 48,
    officers: ["R. Kulkarni (Exec. Engineer)", "S. Shetty (Asst. Engineer)", "M. Rao (Road Inspector)"],
  },
  Garbage: {
    id: "dept-sanitation",
    name: "Solid Waste & Sanitation Dept",
    slaHours: 24,
    officers: ["A. Nair (Sanitation Officer)", "P. D'Souza (Ward Supervisor)"],
  },
  Drainage: {
    id: "dept-drainage",
    name: "Stormwater & Drainage Division",
    slaHours: 36,
    officers: ["V. Kamath (Drainage Engineer)", "K. Bhat (Field Supervisor)"],
  },
  "Water Supply": {
    id: "dept-water",
    name: "Municipal Water Supply Board",
    slaHours: 24,
    officers: ["N. Hegde (Water Works Eng.)", "D. Alva (Pipeline Inspector)"],
  },
  Streetlights: {
    id: "dept-electrical",
    name: "Civic Electrical & Lighting Cell",
    slaHours: 36,
    officers: ["T. Pai (Electrical Engineer)", "G. Nayak (Line Technician)"],
  },
  "Public Safety": {
    id: "dept-safety",
    name: "Civic Safety & Traffic Coordination",
    slaHours: 12,
    officers: ["Inspector R. Menon", "L. Fernandes (Safety Officer)"],
  },
};

const CATEGORY_KEYWORDS: Record<GrievanceCategory, string[]> = {
  Roads: ["pothole", "road", "asphalt", "crater", "pavement", "tar", "bump", "junction", "footpath", "crack", "cave-in"],
  Garbage: ["garbage", "trash", "waste", "dump", "litter", "bin", "smell", "stink", "collection", "sweeping"],
  Drainage: ["drain", "drainage", "clog", "blocked", "sewer", "overflow", "waterlogging", "flood", "culvert", "manhole"],
  "Water Supply": ["water", "pipe", "leak", "burst", "tap", "supply", "pressure", "contaminated", "valve", "drinking"],
  Streetlights: ["streetlight", "light", "lamp", "pole", "dark", "bulb", "flicker", "blackout", "outage", "illumination"],
  "Public Safety": ["safety", "hazard", "exposed", "wire", "danger", "accident", "broken", "railing", "tree", "fallen", "guard"],
};

/**
 * Mock AI Complaint Classifier (keyword + heuristic scoring).
 * Clearly marked as simulated AI output; designed to be swapped for an LLM/ML endpoint later.
 */
export function classifyComplaintMock(title: string, description: string): AIClassificationResult {
  const text = `${title} ${description}`.toLowerCase();
  const scores: Record<GrievanceCategory, string[]> = {
    Roads: [],
    Garbage: [],
    Drainage: [],
    "Water Supply": [],
    Streetlights: [],
    "Public Safety": [],
  };

  for (const cat of GRIEVANCE_CATEGORIES) {
    for (const kw of CATEGORY_KEYWORDS[cat]) {
      if (text.includes(kw)) scores[cat].push(kw);
    }
  }

  let bestCat: GrievanceCategory = "Roads";
  let bestMatches: string[] = [];
  for (const cat of GRIEVANCE_CATEGORIES) {
    if (scores[cat].length > bestMatches.length) {
      bestCat = cat;
      bestMatches = scores[cat];
    }
  }

  const confidence =
    bestMatches.length === 0
      ? 0.54
      : Math.min(0.97, 0.72 + bestMatches.length * 0.07);

  const reasoning =
    bestMatches.length > 0
      ? `Matched ${bestMatches.length} domain signal${bestMatches.length > 1 ? "s" : ""} (${bestMatches.slice(0, 4).join(", ")}) -> ${DEPARTMENTS[bestCat].name}.`
      : `No strong keyword match found; defaulted to ${bestCat} for manual review.`;

  return {
    predictedCategory: bestCat,
    responsibleDepartment: DEPARTMENTS[bestCat].name,
    confidence: Number(confidence.toFixed(2)),
    matchedKeywords: bestMatches,
    reasoning,
    isMockAI: true,
  };
}

export interface EvidenceFileInput {
  name: string;
  type: string;
  sizeBytes: number;
  width?: number;
  height?: number;
  hash?: string;
}

const ALLOWED_MIME = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp"]);
const MAX_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

/**
 * Mock AI Evidence Verification Engine.
 * Never claims authenticity blindly; validates format, size, resolution/clarity, category relevance, and reuse.
 */
export function verifyEvidenceMock(
  file: EvidenceFileInput | null,
  category: GrievanceCategory,
  existingHashes: string[],
): EvidenceVerificationResult {
  if (!file) {
    return {
      status: "No Evidence",
      confidence: 0.25,
      formatValid: false,
      sizeValid: false,
      relevanceScore: 0,
      clarityScore: 0,
      possibleReuse: false,
      reasons: ["No photograph attached. Field verification or citizen photo required."],
      isMockAI: true,
    };
  }

  const reasons: string[] = [];
  const formatValid = ALLOWED_MIME.has(file.type.toLowerCase()) || /\.(jpe?g|png|webp)$/i.test(file.name);
  const sizeValid = file.sizeBytes > 2_000 && file.sizeBytes <= MAX_SIZE_BYTES;
  const sizeKb = Math.round(file.sizeBytes / 1024);

  if (!formatValid) reasons.push(`Unsupported file format (${file.type || "unknown"}). Use JPEG, PNG, or WebP.`);
  if (file.sizeBytes <= 2_000) reasons.push(`File too small (${sizeKb} KB) — likely corrupted or thumbnail.`);
  if (file.sizeBytes > MAX_SIZE_BYTES) reasons.push(`File exceeds 10 MB limit (${(file.sizeBytes / (1024 * 1024)).toFixed(1)} MB).`);

  // Clarity heuristic based on dimensions or file size
  let clarityScore = 0.84;
  if (file.width && file.height) {
    if (file.width < 320 || file.height < 240) {
      clarityScore = 0.42;
      reasons.push(`Low image resolution (${file.width}×${file.height}px) may obscure defect details.`);
    } else {
      clarityScore = 0.91;
    }
  } else if (sizeKb < 18) {
    clarityScore = 0.48;
    reasons.push("Low file byte density suggests heavy compression or blurry capture.");
  }

  // Category relevance heuristic (from filename signals in mock mode)
  const lower = file.name.toLowerCase();
  const catKeywords = CATEGORY_KEYWORDS[category];
  const hasCatHint = catKeywords.some((k) => lower.includes(k));
  const unrelatedHint = ["selfie", "meme", "screenshot", "invoice", "doc"].some((k) => lower.includes(k));

  let relevanceScore = hasCatHint ? 0.92 : 0.78;
  if (unrelatedHint) {
    relevanceScore = 0.28;
    reasons.push(`Filename/content signals suggest image may be unrelated to ${category}.`);
  }

  // Reuse check against existing hashes
  const hash = file.hash ?? `${file.name.toLowerCase()}::${file.sizeBytes}`;
  const possibleReuse = existingHashes.includes(hash);
  if (possibleReuse) {
    reasons.push("Image fingerprint matches a previously submitted report (possible duplicate or reused photo).");
  }

  let status: EvidenceVerificationResult["status"] = "Verified";
  if (!formatValid || !sizeValid || unrelatedHint) {
    status = "Flagged";
  } else if (possibleReuse || clarityScore < 0.6) {
    status = "Needs Review";
  }

  if (reasons.length === 0) {
    reasons.push(
      `Format (${file.type || "image"}) and size (${sizeKb} KB) validated; visual clarity (${Math.round(clarityScore * 100)}%) and ${category} context checks passed (Simulated AI).`,
    );
  }

  const confidence = Number(
    Math.max(0.15, Math.min(0.96, (clarityScore * 0.5 + relevanceScore * 0.5) * (possibleReuse ? 0.75 : 1))).toFixed(2),
  );

  return {
    status,
    confidence,
    formatValid,
    sizeValid,
    relevanceScore: Number(relevanceScore.toFixed(2)),
    clarityScore: Number(clarityScore.toFixed(2)),
    possibleReuse,
    reasons,
    fileName: file.name,
    fileSizeKb: sizeKb,
    imageHash: hash,
    isMockAI: true,
  };
}

/**
 * Explainable 5-factor Priority Scoring Engine (0–100).
 */
export function calculatePriorityScore(input: {
  severityRating: number; // 1..5
  affectedCitizens: number;
  locationImportanceScore: number; // 1..5
  locationImportanceLabel: string;
  ageHours: number;
  evidenceConfidence: number; // 0..1
}): PriorityAssessment {
  const severity = Math.round((Math.min(5, Math.max(1, input.severityRating)) / 5) * 25);
  // Log-like saturation so 1 -> 6, 3 -> 16, 5+ -> 21..25
  const affectedPeople = Math.min(25, Math.round(6 + Math.log2(Math.max(1, input.affectedCitizens)) * 6.5));
  const locationImportance = Math.round((Math.min(5, Math.max(1, input.locationImportanceScore)) / 5) * 20);
  const complaintAge = Math.min(15, Math.round((Math.max(0, input.ageHours) / 72) * 15));
  const evidenceConfidence = Math.round(Math.min(1, Math.max(0, input.evidenceConfidence)) * 15);

  const factors: PriorityFactorBreakdown = {
    severity,
    affectedPeople,
    locationImportance,
    complaintAge,
    evidenceConfidence,
  };

  const score = Math.min(
    100,
    factors.severity + factors.affectedPeople + factors.locationImportance + factors.complaintAge + factors.evidenceConfidence,
  );

  let tier: PriorityTier = "Low";
  if (score >= 80) tier = "Critical";
  else if (score >= 60) tier = "High";
  else if (score >= 35) tier = "Medium";

  const explanation = `Scored ${score}/100 (${tier}): severity ${input.severityRating}/5 (+${severity}), ${input.affectedCitizens} affected citizen${input.affectedCitizens === 1 ? "" : "s"} (+${affectedPeople}), ${input.locationImportanceLabel} (+${locationImportance}), age ${Math.round(input.ageHours)}h (+${complaintAge}), and ${Math.round(input.evidenceConfidence * 100)}% evidence confidence (+${evidenceConfidence}).`;

  return {
    score,
    tier,
    factors,
    explanation,
    isMockAI: true,
  };
}

export function haversineMeters(a: [number, number], b: [number, number]): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b[1] - a[1]);
  const dLon = toRad(b[0] - a[0]);
  const lat1 = toRad(a[1]);
  const lat2 = toRad(b[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function tokenSimilarity(a: string, b: string): number {
  const tok = (s: string) =>
    new Set(
      s
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, " ")
        .split(/\s+/)
        .filter((w) => w.length > 2),
    );
  const sa = tok(a);
  const sb = tok(b);
  if (sa.size === 0 || sb.size === 0) return 0;
  let inter = 0;
  for (const w of sa) if (sb.has(w)) inter++;
  return inter / new Set([...sa, ...sb]).size;
}

export interface DuplicateMatch {
  matchedGrievance: Grievance;
  distanceMeters: number;
  textSimilarity: number;
  reason: string;
}

/**
 * Duplicate Complaint Detection & Clustering Engine.
 * Matches open complaints with same category within 85 m or high text + proximity overlap.
 */
export function detectDuplicateCluster(
  candidate: {
    title: string;
    description: string;
    category: GrievanceCategory;
    lonlat: [number, number];
  },
  existing: Grievance[],
): DuplicateMatch | null {
  let best: DuplicateMatch | null = null;

  for (const g of existing) {
    if (g.status === "Resolved" || g.status === "Rejected") continue;
    if (g.category !== candidate.category) continue;

    const dist = haversineMeters(candidate.lonlat, g.lonlat);
    const sim = tokenSimilarity(`${candidate.title} ${candidate.description}`, `${g.title} ${g.description}`);

    const isMatch = dist <= 85 && (sim >= 0.14 || dist <= 40);
    if (isMatch && (!best || dist < best.distanceMeters)) {
      best = {
        matchedGrievance: g,
        distanceMeters: Math.round(dist),
        textSimilarity: Number(sim.toFixed(2)),
        reason: `Same category (${candidate.category}), ${Math.round(dist)} m apart, ${Math.round(sim * 100)}% description overlap.`,
      };
    }
  }

  return best;
}
