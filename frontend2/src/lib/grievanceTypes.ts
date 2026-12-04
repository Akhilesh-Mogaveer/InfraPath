export type GrievanceCategory =
  | "Roads"
  | "Garbage"
  | "Drainage"
  | "Water Supply"
  | "Streetlights"
  | "Public Safety";

export type GrievanceStatus =
  | "Submitted"
  | "Under Review"
  | "Assigned"
  | "In Progress"
  | "Resolved"
  | "Rejected";

export type PriorityTier = "Critical" | "High" | "Medium" | "Low";

export type EvidenceStatus = "Verified" | "Needs Review" | "Flagged" | "No Evidence";

export interface DepartmentInfo {
  id: string;
  name: string;
  slaHours: number;
  officers: string[];
}

export interface AIClassificationResult {
  predictedCategory: GrievanceCategory;
  responsibleDepartment: string;
  confidence: number; // 0..1
  matchedKeywords: string[];
  reasoning: string;
  isMockAI: true;
}

export interface EvidenceVerificationResult {
  status: EvidenceStatus;
  confidence: number; // 0..1
  formatValid: boolean;
  sizeValid: boolean;
  relevanceScore: number; // 0..1
  clarityScore: number; // 0..1
  possibleReuse: boolean;
  reasons: string[];
  fileName?: string;
  fileSizeKb?: number;
  imageHash?: string;
  isMockAI: true;
}

export interface PriorityFactorBreakdown {
  severity: number; // 0..25
  affectedPeople: number; // 0..25
  locationImportance: number; // 0..20
  complaintAge: number; // 0..15
  evidenceConfidence: number; // 0..15
}

export interface PriorityAssessment {
  score: number; // 0..100
  tier: PriorityTier;
  factors: PriorityFactorBreakdown;
  explanation: string;
  isMockAI: true;
}

export interface CitizenReport {
  reportId: string;
  citizenName: string;
  submittedAt: string;
  description: string;
  lonlat: [number, number];
  gpsAccuracyM: number;
  photoUrl?: string;
  photoHash?: string;
  evidence: EvidenceVerificationResult;
}

export interface ResolutionEvent {
  id: string;
  timestamp: string;
  actor: string;
  action: string;
  status?: GrievanceStatus;
  note?: string;
}

export interface Grievance {
  id: string;
  clusterId: string;
  title: string;
  description: string;
  category: GrievanceCategory;
  aiClassification: AIClassificationResult;
  manualCategoryOverride: boolean;
  locationName: string;
  zone: string;
  lonlat: [number, number];
  locationImportanceLabel: string;
  locationImportanceScore: number; // 1..5
  severityRating: number; // 1..5
  affectedCitizens: number;
  status: GrievanceStatus;
  department: string;
  assignedOfficer: string | null;
  createdAt: string;
  updatedAt: string;
  deadlineAt: string;
  escalated: boolean;
  escalationReason?: string;
  priority: PriorityAssessment;
  reports: CitizenReport[];
  beforePhotoUrl?: string;
  afterPhotoUrl?: string;
  afterPhotoNote?: string;
  history: ResolutionEvent[];
}
