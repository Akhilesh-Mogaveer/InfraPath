/** Indian number and money formatting. */

function groupIndian(n: number): string {
  const s = Math.round(Math.abs(n)).toString();
  if (s.length <= 3) return (n < 0 ? "−" : "") + s;
  const tail = s.slice(-3);
  let head = s.slice(0, -3);
  const parts: string[] = [];
  while (head.length > 2) {
    parts.unshift(head.slice(-2));
    head = head.slice(0, -2);
  }
  if (head) parts.unshift(head);
  return (n < 0 ? "−" : "") + parts.join(",") + "," + tail;
}

/** ₹3.2 lakh · ₹1.15 crore · ₹45,000 */
export function inr(n: number): string {
  if (Math.abs(n) >= 1e7) return `₹${(n / 1e7).toFixed(2)} crore`;
  if (Math.abs(n) >= 1e5) {
    const v = n / 1e5;
    return `₹${v >= 100 ? v.toFixed(0) : v.toFixed(1)} lakh`;
  }
  return `₹${groupIndian(n)}`;
}

export function int(n: number): string {
  return groupIndian(n);
}

export function fixed(n: number, d = 1): string {
  return n.toFixed(d);
}

export function pct(f: number, d = 0): string {
  return `${(f * 100).toFixed(d)}%`;
}

export function crewDays(n: number): string {
  return `${n % 1 === 0 ? n.toFixed(0) : n.toString()} crew-day${n === 1 ? "" : "s"}`;
}

const IST = "Asia/Kolkata";

export function dateTime(iso: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: IST, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false,
  }).format(new Date(iso));
}

export function date(iso: string): string {
  return new Intl.DateTimeFormat("en-IN", { timeZone: IST, day: "numeric", month: "short", year: "numeric" })
    .format(new Date(iso));
}

export function ago(iso: string): string {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 90) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400 * 2) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} days ago`;
}

export const TYPE_LABEL: Record<string, string> = {
  road: "Road segment",
  drain: "Drain reach",
  streetlight: "Streetlight",
  water: "Water line",
  building: "Public building",
};

export const CATEGORY_LABEL: Record<string, string> = {
  pothole: "Pothole",
  drain_blockage: "Drain blockage",
  streetlight_out: "Streetlight out",
  water_leak: "Water leak",
  building_damage: "Building damage",
};

export const RISK_LABELS = ["Low", "Moderate", "Elevated", "High", "Severe"];
export const RISK_COLORS = ["#EFE6D2", "#E9C98B", "#DE9A4A", "#C2562A", "#8C1D18"];
export const RISK_TEXT = ["#1A1A17", "#1A1A17", "#1A1A17", "#FFFFFF", "#FFFFFF"];

export const FACTORS = ["condition", "consequence", "evidence", "monsoon", "equity"] as const;
export const FACTOR_LABEL: Record<(typeof FACTORS)[number], string> = {
  condition: "Condition",
  consequence: "Consequence",
  evidence: "Evidence",
  monsoon: "Monsoon",
  equity: "Equity",
};
export const FACTOR_COLOR: Record<(typeof FACTORS)[number], string> = {
  condition: "var(--color-f-condition)",
  consequence: "var(--color-f-consequence)",
  evidence: "var(--color-f-evidence)",
  monsoon: "var(--color-f-monsoon)",
  equity: "var(--color-f-equity)",
};

export const TRUST_LABEL: Record<string, string> = { gps: "GPS", photo: "Photo", severity: "Severity", reporter: "Reporter", time: "Timing" };
