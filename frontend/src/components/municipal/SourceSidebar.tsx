import { BookOpen, Building2, CheckCircle2, Clock, Database, History, KeyRound, ShieldAlert, WifiOff, XCircle } from "lucide-react";
import type { MunicipalSource, SourceCategory, ValidationStatus } from "../../lib/municipalApi";
import { Skel } from "../States";

const STATUS_STYLE: Record<ValidationStatus, { label: string; cls: string }> = {
  verified: { label: "Verified", cls: "bg-[#E3EFE8] text-[#1F5135] border-[#B9D9C6]" },
  unverified: { label: "Unverified", cls: "bg-paper-2 text-ink-2 border-rule-2" },
  failed: { label: "Failed", cls: "bg-[#F8E7E6] text-warn border-[#DFB4B1]" },
  blocked: { label: "Blocked", cls: "bg-[#F8E7E6] text-warn border-[#DFB4B1]" },
  unavailable: { label: "Unavailable", cls: "bg-[#F8E7E6] text-warn border-[#DFB4B1]" },
  auth_required: { label: "Auth required", cls: "bg-[#FBF3E0] text-[#805500] border-[#E5CE9A]" },
};

const SECTION_META: Record<
  SourceCategory,
  { title: string; subtitle: string; badgeCls: string }
> = {
  official_connection: {
    title: "Official Municipal Connections",
    subtitle: "Official portals & status systems inspected directly.",
    badgeCls: "bg-[#E7EFF8] text-[#1F4B7A] border-[#BFD2EA]",
  },
  official_reference: {
    title: "Official Reference Data",
    subtitle: "Verified public taxonomy APIs (never complaint records).",
    badgeCls: "bg-[#E3EFE8] text-[#1F5135] border-[#B9D9C6]",
  },
  external_dataset: {
    title: "External / Historical Datasets",
    subtitle: "Third-party CSV archives & community snapshots.",
    badgeCls: "bg-paper-2 text-ink-2 border-rule-2",
  },
};

function StatusIcon({ status }: { status: ValidationStatus }) {
  if (status === "verified") return <CheckCircle2 size={12} className="text-ok shrink-0" />;
  if (status === "blocked") return <ShieldAlert size={12} className="text-warn shrink-0" />;
  if (status === "unavailable") return <WifiOff size={12} className="text-warn shrink-0" />;
  if (status === "auth_required") return <KeyRound size={12} className="text-[#805500] shrink-0" />;
  if (status === "failed") return <XCircle size={12} className="text-warn shrink-0" />;
  return <Clock size={12} className="text-muted shrink-0" />;
}

function SectionIcon({ category }: { category: SourceCategory }) {
  if (category === "official_connection") return <Building2 size={13} className="text-[#1F4B7A] shrink-0" />;
  if (category === "official_reference") return <BookOpen size={13} className="text-[#1F5135] shrink-0" />;
  return <History size={13} className="text-ink-2 shrink-0" />;
}

function formatCollectionTs(ts: string | null | undefined): string {
  if (!ts) return "None recorded";
  const d = new Date(ts);
  return Number.isNaN(d.getTime()) ? ts : d.toLocaleDateString();
}

export interface SourceSidebarProps {
  city: string;
  onCityChange: (city: string) => void;
  sources: MunicipalSource[];
  loading: boolean;
  selectedSourceId: string;
  onSelectSource: (sourceId: string) => void;
  onValidate: (sourceId: string) => void;
  onIngest: (sourceId: string) => void;
  onRefreshReference?: () => void;
  refreshingReference?: boolean;
  busySourceId: string | null;
  actionNote: string | null;
  actionError: string | null;
}

export function SourceSidebar({
  city,
  onCityChange,
  sources,
  loading,
  selectedSourceId,
  onSelectSource,
  onValidate,
  onIngest,
  onRefreshReference,
  refreshingReference,
  busySourceId,
  actionNote,
  actionError,
}: SourceSidebarProps) {
  const orderedCategories: SourceCategory[] = [
    "official_connection",
    "official_reference",
    "external_dataset",
  ];

  const grouped: Record<SourceCategory, MunicipalSource[]> = {
    official_connection: [],
    official_reference: [],
    external_dataset: [],
  };

  for (const src of sources) {
    const cat = src.source_category ?? "external_dataset";
    grouped[cat].push(src);
  }

  return (
    <aside aria-label="Municipal sources sidebar" className="border-r border-rule bg-paper flex flex-col min-h-0">
      <div className="p-4 border-b border-rule">
        <div className="flex items-center gap-2">
          <Database size={16} className="text-accent shrink-0" />
          <h1 className="text-md font-semibold">Municipal sources</h1>
        </div>
        <p className="text-xs text-ink-2 mt-1">
          Isolated from Mangaluru priority queue. Distinguishes official connections, reference metadata, and external archives.
        </p>

        <div className="mt-3">
          <label htmlFor="municipal-city-select" className="text-2xs uppercase tracking-wider text-muted block mb-1">
            City dataset
          </label>
          <select
            id="municipal-city-select"
            value={city}
            onChange={(e) => onCityChange(e.target.value)}
            className="w-full px-2.5 py-1.5 text-sm border border-rule-2 rounded-sm bg-card"
          >
            <option value="Bengaluru">Bengaluru (BBMP)</option>
            <option value="Mangaluru">Mangaluru (external portal status)</option>
          </select>
        </div>
      </div>

      {(actionNote || actionError) && (
        <div className="px-4 pt-3">
          {actionNote && (
            <p role="status" className="text-xs px-2.5 py-2 rounded-sm border border-[#B9D9C6] bg-[#E3EFE8] text-[#1F5135]">
              {actionNote}
            </p>
          )}
          {actionError && (
            <p role="alert" className="text-xs px-2.5 py-2 rounded-sm border border-[#DFB4B1] bg-[#F8E7E6] text-warn">
              {actionError}
            </p>
          )}
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-5">
        {loading ? (
          <>
            <Skel h={88} />
            <Skel h={88} />
            <Skel h={88} />
          </>
        ) : sources.length === 0 ? (
          <p className="text-sm text-muted">No sources configured for {city}.</p>
        ) : (
          orderedCategories.map((category) => {
            const list = grouped[category];
            const sec = SECTION_META[category];
            return (
              <section key={category} aria-label={sec.title} className="flex flex-col gap-2.5">
                <div className="flex items-center justify-between gap-2 border-b border-rule pb-1.5">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <SectionIcon category={category} />
                    <h2 className="text-xs font-semibold uppercase tracking-wider text-ink truncate">
                      {sec.title}
                    </h2>
                  </div>
                  <span className="text-2xs text-muted num shrink-0">{list.length}</span>
                </div>
                <p className="text-2xs text-muted -mt-1">{sec.subtitle}</p>

                {list.length === 0 ? (
                  <p className="text-xs text-muted italic px-2 py-1.5 border border-dashed border-rule rounded-sm">
                    No {sec.title.toLowerCase()} configured for {city}.
                  </p>
                ) : (
                  list.map((src) => {
                    const st = STATUS_STYLE[src.validation_status] ?? STATUS_STYLE.unverified;
                    const active = selectedSourceId === src.source_id;
                    const busy = busySourceId === src.source_id;
                    const isRestrictedOfficial =
                      src.validation_status === "blocked" ||
                      src.validation_status === "unavailable" ||
                      src.validation_status === "auth_required";
                    const isRef = Boolean(src.is_reference_only || category === "official_reference");
                    const canFilterComplaints = !isRef && category === "external_dataset";

                    return (
                      <div
                        key={src.source_id}
                        className={`border rounded-md p-3 bg-card transition-colors ${
                          active ? "border-accent ring-1 ring-accent/20" : "border-rule"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          {canFilterComplaints ? (
                            <button
                              type="button"
                              onClick={() => onSelectSource(active ? "" : src.source_id)}
                              className="text-left font-medium text-sm text-ink hover:text-accent"
                            >
                              {src.source_name}
                            </button>
                          ) : (
                            <span className="text-left font-medium text-sm text-ink">
                              {src.source_name}
                            </span>
                          )}
                          <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 text-2xs border rounded-sm shrink-0 ${st.cls}`}>
                            <StatusIcon status={src.validation_status} />
                            {st.label}
                          </span>
                        </div>

                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <span className={`px-1.5 py-0.5 text-2xs border rounded-sm ${sec.badgeCls}`}>
                            {src.official_or_external ?? (category === "external_dataset" ? "External" : "Official")}
                          </span>
                          <span className="text-2xs text-muted num">
                            {src.source_id}
                          </span>
                        </div>

                        <dl className="mt-2 grid grid-cols-1 gap-1 text-2xs text-ink-2">
                          <div>
                            <dt className="inline text-muted">Classification: </dt>
                            <dd className="inline font-medium text-ink">{src.classification ?? src.csv_status}</dd>
                          </div>
                          <div>
                            <dt className="inline text-muted">Owner: </dt>
                            <dd className="inline">{src.source_owner ?? src.municipality}</dd>
                          </div>
                          <div>
                            <dt className="inline text-muted">Method: </dt>
                            <dd className="inline">{src.collection_method}</dd>
                          </div>
                          <div>
                            <dt className="inline text-muted">Access: </dt>
                            <dd className="inline">{src.access_type ?? src.adapter_type.toUpperCase()}</dd>
                          </div>
                          <div className="flex flex-wrap gap-x-3 gap-y-0.5">
                            <span>
                              <span className="text-muted">Last collected: </span>
                              <span className="num">{formatCollectionTs(src.last_successful_collection)}</span>
                            </span>
                            {src.latest_report_date && (
                              <span>
                                <span className="text-muted">Latest report: </span>
                                <span className="num">{src.latest_report_date}</span>
                              </span>
                            )}
                          </div>
                          <div>
                            <dt className="inline text-muted">
                              {isRef ? "Reference items: " : "Records: "}
                            </dt>
                            <dd className="inline num font-medium text-ink">
                              {src.record_count ?? 0}
                              {isRef ? " (metadata only)" : ""}
                            </dd>
                          </div>
                        </dl>

                        <p className="text-2xs text-muted mt-1.5 border-t border-rule/60 pt-1.5">
                          <span className="font-medium text-ink-2">Limitations: </span>
                          {src.access_limitations ?? src.fields_or_notes}
                        </p>

                        {src.pii_excluded_columns.length > 0 && (
                          <p className="text-2xs text-ok mt-1">
                            PII excluded: {src.pii_excluded_columns.join(", ")}
                          </p>
                        )}

                        {src.supports_authorized_export && (
                          <p className="text-2xs text-ink-2 mt-1 italic">
                            Extension point ready for authorized CSV/Excel/PDF exports.
                          </p>
                        )}

                        {src.errors.length > 0 && (
                          <p className="text-2xs text-warn mt-1">{src.errors[0]}</p>
                        )}

                        <div className="mt-2.5 flex items-center gap-2">
                          {isRef ? (
                            <button
                              type="button"
                              disabled={Boolean(refreshingReference)}
                              onClick={() => onRefreshReference?.()}
                              className="px-2 py-1 text-xs border border-rule-2 rounded-sm bg-paper hover:bg-paper-2 disabled:opacity-45"
                            >
                              {refreshingReference ? "Refreshing…" : "Refresh reference"}
                            </button>
                          ) : (
                            <>
                              <button
                                type="button"
                                disabled={busy || isRestrictedOfficial}
                                onClick={() => onValidate(src.source_id)}
                                className="px-2 py-1 text-xs border border-rule-2 rounded-sm bg-paper hover:bg-paper-2 disabled:opacity-45"
                                title={isRestrictedOfficial ? "Official connection cannot be scraped without authorization" : "Validate schema and license"}
                              >
                                {busy ? "Working…" : "Validate"}
                              </button>
                              <button
                                type="button"
                                disabled={busy || isRestrictedOfficial || !src.approved}
                                onClick={() => onIngest(src.source_id)}
                                className="px-2 py-1 text-xs rounded-sm bg-ink text-paper hover:bg-ink-2 disabled:opacity-40"
                                title={src.approved ? "Collect and normalize dataset" : "Requires validation and approval"}
                              >
                                Ingest
                              </button>
                            </>
                          )}

                          {src.source_page_url && (
                            <a
                              href={src.source_page_url}
                              target="_blank"
                              rel="noreferrer"
                              className="ml-auto text-2xs text-accent underline underline-offset-2"
                            >
                              Source
                            </a>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </section>
            );
          })
        )}
      </div>
    </aside>
  );
}
