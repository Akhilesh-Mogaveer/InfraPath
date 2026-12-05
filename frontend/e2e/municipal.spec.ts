import { expect, test } from "@playwright/test";
import path from "node:path";
import { signIn } from "./session";

// Municipal data is a staff page, so each test arrives signed in as the commissioner (see e2e/session.ts).
test.beforeEach(async ({ page }) => { await signIn(page.context(), "commissioner"); });

test("Municipal Data live source separation, preserved Sahaaya sample, reference metadata, and Mangaluru isolation", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });

  await page.goto("/");
  await expect(page.getByText("InfraPath", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Municipal data" })).toBeVisible();

  await page.getByRole("link", { name: "Municipal data" }).click();
  await expect(page).toHaveURL(/\/municipal$/);
  await expect(page.getByRole("heading", { name: /Municipal Data Intelligence — Bengaluru/ })).toBeVisible();

  const sidebar = page.getByLabel("Municipal sources sidebar");
  await expect(sidebar).toBeVisible();
  await expect(sidebar.getByRole("heading", { name: "Official Municipal Connections" })).toBeVisible();
  await expect(sidebar.getByRole("heading", { name: "Official Reference Data" })).toBeVisible();
  await expect(sidebar.getByRole("heading", { name: "External / Historical Datasets" })).toBeVisible();

  // Official connections show accurate accessibility statuses (never marked Verified)
  await expect(sidebar.getByText("BBMP_OFFICIAL_PORTAL")).toBeVisible();
  await expect(sidebar.getByText("BBMP_SAHAAYA2_PORTAL")).toBeVisible();
  await expect(sidebar.getByText("Auth required", { exact: true })).toBeVisible();
  await expect(sidebar.getByText("BENSCL_COMPLAINT_LOOKUP")).toBeVisible();
  await expect(sidebar.getByText("BENSCL_OPEN_DATA")).toBeVisible();

  // Official reference metadata section and main card remain strictly separate from complaint counts
  const refCard = page.getByLabel("Official municipal reference metadata");
  await expect(refCard).toBeVisible();
  await expect(refCard.getByText(/Reference taxonomy only · Not complaint records/)).toBeVisible();

  // Preserved 200-record BBMP_SAHAAYA_GRIEVANCES historical sample + Phase 4 verified full-dataset profile
  await expect(page.getByLabel("Municipal analytics")).toContainText("200");
  await expect(sidebar.getByText("2026-08-21")).toBeVisible();

  const execOverview = page.getByLabel("Executive municipal overview");
  await expect(execOverview).toBeVisible();
  await expect(execOverview).toContainText(/12,30,890|1,230,890/);
  await expect(execOverview).toContainText("485");
  await expect(execOverview).toContainText("Privacy verified");

  await expect(page.getByLabel("Temporal complaint trends")).toContainText("79 months");
  await expect(page.getByLabel("Ward complaint analytics")).toContainText("Jnanabharathi Ward");
  await expect(page.getByLabel("Category and subcategory analysis")).toContainText("Street Light Not Working");
  await expect(page.getByLabel("Status and resolution analytics")).toContainText("Closed");
  await expect(page.getByLabel("Conditional municipal map")).toContainText("Map hidden:");

  const riskPanel = page.getByLabel("Infrastructure risk intelligence");
  await expect(riskPanel).toBeVisible();
  await expect(riskPanel).toContainText("Phase 5: Explainable Infrastructure Risk Intelligence — Bengaluru");
  await expect(riskPanel).toContainText("Verification required before dispatch");
  await expect(riskPanel).toContainText("Measured Inputs (Observed Only)");
  await expect(riskPanel).toContainText("Assumptions Used (Transparent Defaults)");
  await expect(riskPanel).toContainText("Factor Score Contributions (Sum = 100%)");

  // Phase 6: Maintenance budget optimizer, 3-way comparison & work-package CSV download
  const optPanel = page.getByLabel("Municipal maintenance budget optimizer");
  await expect(optPanel).toBeVisible();
  await expect(optPanel).toContainText("Phase 6: Budget & Maintenance Work-Package Optimizer — Bengaluru");
  await expect(optPanel.getByLabel("Allocation strategy comparison")).toContainText("Optimized (0/1 ILP)");
  await expect(optPanel.getByLabel("Allocation strategy comparison")).toContainText("Highest-Risk-First");
  await expect(optPanel.getByLabel("Allocation strategy comparison")).toContainText("First-Come-First-Served");
  await expect(optPanel).toContainText("Illustrative · Needs estimate");

  const optDlPromise = page.waitForEvent("download");
  await optPanel.getByRole("link", { name: "Download work-package CSV" }).click();
  const optDl = await optDlPromise;
  expect(optDl.suggestedFilename()).toBe("municipal-work-package-bengaluru.csv");

  // Filter temporal trends and verify downloadable aggregate CSV works
  await page.getByLabel("From", { exact: true }).fill("2025-01-01");
  await page.getByLabel("To", { exact: true }).fill("2025-12-31");
  await expect(page.getByLabel("Temporal complaint trends")).toContainText("Showing 12 months");

  const aggExport = page
    .getByLabel("Downloadable aggregate reports")
    .getByRole("link", { name: "csv" })
    .first();
  const aggDlPromise = page.waitForEvent("download");
  await aggExport.click();
  const aggDl = await aggDlPromise;
  expect(aggDl.suggestedFilename()).toContain("bengaluru.csv");

  if (process.env.PW_SHOT_DIR) {
    await page.screenshot({ path: path.join(process.env.PW_SHOT_DIR, "municipal-live.png") });
  }

  // Verify Mangaluru city dataset shows blocked portal & empty Phase 4 profiling state without fabricating data
  await page.getByLabel("City dataset").selectOption("Mangaluru");
  await expect(sidebar.getByText(/MANGALURU_SMARTCITY_STATUS/)).toBeVisible();
  await expect(sidebar.getByText("Blocked", { exact: true })).toBeVisible();
  await expect(sidebar.locator("button", { hasText: "Validate" })).toBeDisabled();
  await expect(sidebar.locator("button", { hasText: "Ingest" })).toBeDisabled();
  await expect(page.getByLabel("Executive municipal overview")).toContainText("No verified Phase 3 profiling aggregates exist for Mangaluru");
  await expect(page.getByLabel("Infrastructure risk intelligence")).toContainText("No verified municipal complaint records have been ingested for Mangaluru to compute risk intelligence");
  await expect(page.getByLabel("Municipal maintenance budget optimizer")).toContainText("No verified municipal complaint records have been ingested for Mangaluru");
  await expect(page.getByLabel("Municipal analytics")).toContainText("No ingested municipal records yet");

  // Disabled CSV export when Mangaluru has zero records
  const exportLink = page.getByRole("link", { name: "Export CSV" });
  await expect(exportLink).toHaveAttribute("aria-disabled", "true");
  await expect(exportLink).toHaveAttribute("tabindex", "-1");
  await exportLink.evaluate((el) => (el as HTMLAnchorElement).click());
  await expect(page).toHaveURL(/\/municipal$/);

  // Verify navigation back to Mangaluru Briefing still works
  await page.getByRole("link", { name: "Briefing" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { name: "Maintenance queue" })).toBeVisible();

  expect(errors).toEqual([]);
});

test("Municipal Data empty states and reference API error handling", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });

  await page.route("**/api/municipal/**", async (route) => {
    const url = new URL(route.request().url());
    const p = url.pathname;
    if (p.endsWith("/sources")) {
      return route.fulfill({ json: { items: [], total: 0 } });
    }
    if (p.endsWith("/reference-data")) {
      return route.fulfill({
        json: {
          city: "Bengaluru",
          reference_only: true,
          notice: "Official public reference metadata only. Not complaint records.",
          departments: [],
          categories: [],
          raw_category_entries: 0,
          sources: {
            BBMP_REF_DEPARTMENTS: {
              source_id: "BBMP_REF_DEPARTMENTS",
              url: "https://nammabengaluru.org.in/api/v1/departments/list",
              status: "error",
              schema_verified: false,
              http_status: null,
              item_count: 0,
              last_successful_collection: null,
              last_checked_at: "2026-12-05T00:00:00Z",
              error: "Upstream timeout during test",
            },
          },
          updated_at: "2026-12-05T00:00:00Z",
        },
      });
    }
    if (p.endsWith("/summary")) {
      return route.fulfill({
        json: {
          city: "Bengaluru",
          empty: true,
          empty_reason: "No validated municipal records have been ingested for Bengaluru yet.",
          total_records: 0,
          ward_aggregate_count: 0,
          ward_count: 0,
          category_count: 0,
          geolocated_count: 0,
          has_geo: false,
          total_sources: 0,
          verified_sources: 0,
          blocked_sources: 0,
          last_ingested_at: null,
          checked_at: "2026-12-05T00:00:00Z",
        },
      });
    }
    if (p.endsWith("/profiling")) {
      return route.fulfill({
        json: {
          city: "Bengaluru",
          empty: true,
          empty_reason: "No verified Phase 3 profiling aggregates exist for Bengaluru.",
          overview: null,
          temporal: { by_year: [], by_month: [] },
          wards: { unique_ward_count: 0, top_wards: [], zones: [], proposed_canonical_mapping_for_review: [] },
          categories: { unique_category_count: 0, categories: [], top_subcategories: [] },
          statuses: { status_distribution: [], grouped_summary: {}, grievance_modes: [] },
          geographic: { spatial_analysis_possible: false, geolocated_record_count: 0, geolocated_pct: 0.0 },
          privacy_audit: null,
          facets: { wards: [], categories: [], statuses: [] },
          available_reports: [],
        },
      });
    }
    if (p.endsWith("/risk")) {
      return route.fulfill({
        json: {
          city: "Bengaluru",
          empty: true,
          empty_reason: "No verified municipal complaint records have been ingested for Bengaluru to compute risk intelligence.",
          generated_at: "2026-12-05T00:00:00Z",
          methodology: { formula: "Risk = PoF (1..5) x CoF (1..5), max 25.0", predictive_claim: false, disclaimer: "Requires verification." },
          recurrence_summary: { raw_input_records: 0, deduplicated_records: 0, duplicate_submissions_collapsed: 0, ambiguous_records: 0, recurring_cluster_count: 0 },
          hotspot_summary: { spatial_mode: "unavailable", geolocated_records: 0, authoritative_boundaries: [], coordinates_fabricated: false, hotspots: [] },
          recommendations: [],
          facets: { wards: [], categories: [] },
        },
      });
    }
    if (p.endsWith("/optimizer/run")) {
      return route.fulfill({
        json: {
          city: "Bengaluru",
          empty: true,
          empty_reason: "No municipal repair candidates exist for Bengaluru.",
          requires_municipal_approval: true,
          constraints: { budget_inr: 500000, crews: 4, working_days: 7, crew_capacity: 28 },
          comparison: null,
          selected: [],
          unselected_high_risk: [],
          missing_estimate_items: [],
        },
      });
    }
    if (p.endsWith("/analytics")) {
      return route.fulfill({
        json: {
          city: "Bengaluru",
          empty: true,
          total_filtered: 0,
          has_geo: false,
          geolocated_count: 0,
          geolocated_points: [],
          by_category: [],
          by_status: [],
          by_ward: [],
          by_source: [],
          by_month: [],
          ward_aggregates: [],
        },
      });
    }
    if (p.endsWith("/records")) {
      return route.fulfill({
        json: {
          city: "Bengaluru",
          empty: true,
          total: 0,
          page: 1,
          page_size: 25,
          total_pages: 0,
          has_geo: false,
          items: [],
          facets: { sources: [], categories: [], wards: [], statuses: [] },
        },
      });
    }
    return route.continue();
  });

  await page.goto("/municipal");
  await expect(page.getByLabel("Municipal analytics")).toContainText("No ingested municipal records yet");
  await expect(page.getByLabel("Conditional municipal map")).toContainText("Map hidden:");
  await expect(page.getByLabel("Paginated municipal records")).toContainText("No complaint-level records match the current filters.");
  await expect(page.getByLabel("Official municipal reference metadata")).toContainText("Upstream timeout during test");

  const exportLink = page.getByRole("link", { name: "Export CSV" });
  await expect(exportLink).toHaveAttribute("aria-disabled", "true");
  await expect(exportLink).toHaveAttribute("tabindex", "-1");
  expect(errors).toEqual([]);
});

test("Municipal Data filters, pagination, conditional map, and CSV export with mocked municipal records", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });

  const allRecords = Array.from({ length: 20 }, (_, i) => {
    const idx = i + 1;
    const ward = idx <= 12 ? "Koramangala" : "Indiranagar";
    const category = idx % 2 === 0 ? "Drains" : "Roads";
    const status = idx % 3 === 0 ? "Closed" : "Open";
    return {
      record_uid: `uid-${idx}`,
      city: "Bengaluru",
      municipality: "Bruhat Bengaluru Mahanagara Palike (BBMP)",
      source_id: "BBMP_GRIEVANCES_2025",
      source_ids: ["BBMP_GRIEVANCES_2025"],
      complaint_id: `BBMP-${String(idx).padStart(3, "0")}`,
      category,
      subcategory: category === "Drains" ? "Silt" : "Pothole",
      grievance_date: `2025-02-${String((idx % 20) + 1).padStart(2, "0")}`,
      ward,
      status,
      latitude: 12.935 + idx * 0.001,
      longitude: 77.624 + idx * 0.001,
      pii_excluded: true,
      ambiguous_match: false,
    };
  });

  await page.route("**/api/municipal/**", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    const p = url.searchParams;

    if (path.endsWith("/sources")) {
      return route.fulfill({
        json: {
          total: 1,
          items: [
            {
              source_id: "BBMP_GRIEVANCES_2025",
              city: "Bengaluru",
              municipality: "Bruhat Bengaluru Mahanagara Palike (BBMP)",
              source_name: "BBMP Grievances 2025",
              source_page_url: "https://data.opencity.in/",
              data_download_url: "https://newdata.opencity.in/test.csv",
              collection_method: "CSV download",
              data_granularity: "Complaint-level records",
              fields_or_notes: "Mocked test dataset",
              license_or_usage: "Public Domain",
              csv_status: "Dataset link identified",
              status: "Dataset link identified",
              adapter_type: "csv",
              record_kind: "complaint",
              source_category: "external_dataset",
              source_category_label: "External / Historical Datasets",
              official_or_external: "External",
              classification: "External / Historical",
              source_owner: "OpenCity (Third-party Open Data Archive)",
              access_type: "CSV download",
              access_limitations: "Historical archive.",
              record_count: 20,
              last_successful_collection: "2026-12-05T00:00:00Z",
              latest_report_date: "2025-02-20",
              validation_status: "verified",
              approved: true,
              scraping_permitted: false,
              override_reason: "Validated",
              checked_at: "2026-12-05T00:00:00Z",
              http_status: 200,
              content_type: "text/csv",
              license_verified: true,
              pii_excluded_columns: ["Staff Name", "Staff Remarks"],
              detected_columns: ["Complaint ID", "Category", "Ward", "Grievance Date", "Status"],
              errors: [],
              notes: "",
            },
          ],
        },
      });
    }

    if (path.endsWith("/reference-data")) {
      return route.fulfill({
        json: {
          city: "Bengaluru",
          reference_only: true,
          notice: "Official public reference metadata only. Not complaint records.",
          departments: [{ dept_code: "BBMP", full_name: "BBMP" }],
          categories: [{ cat_id: 1, name: "Road Maintenance(Engg)", labels: ["Road Maintenance(Engg)"] }],
          raw_category_entries: 2,
          sources: {},
          updated_at: "2026-12-05T00:00:00Z",
        },
      });
    }

    if (path.endsWith("/profiling")) {
      return route.fulfill({
        json: {
          city: "Bengaluru",
          empty: true,
          empty_reason: "Skipped in record-map test.",
          overview: null,
          temporal: { by_year: [], by_month: [] },
          wards: { unique_ward_count: 0, top_wards: [], zones: [], proposed_canonical_mapping_for_review: [] },
          categories: { unique_category_count: 0, categories: [], top_subcategories: [] },
          statuses: { status_distribution: [], grouped_summary: {}, grievance_modes: [] },
          geographic: { spatial_analysis_possible: false, geolocated_record_count: 0, geolocated_pct: 0.0 },
          privacy_audit: null,
          facets: { wards: [], categories: [], statuses: [] },
          available_reports: [],
        },
      });
    }
    if (path.endsWith("/risk")) {
      return route.fulfill({
        json: {
          city: "Bengaluru",
          empty: true,
          empty_reason: "Skipped in record-map test.",
          generated_at: "2026-12-05T00:00:00Z",
          methodology: { formula: "Risk = PoF (1..5) x CoF (1..5), max 25.0", predictive_claim: false, disclaimer: "Requires verification." },
          recurrence_summary: { raw_input_records: 0, deduplicated_records: 0, duplicate_submissions_collapsed: 0, ambiguous_records: 0, recurring_cluster_count: 0 },
          hotspot_summary: { spatial_mode: "unavailable", geolocated_records: 0, authoritative_boundaries: [], coordinates_fabricated: false, hotspots: [] },
          recommendations: [],
          facets: { wards: [], categories: [] },
        },
      });
    }
    if (path.endsWith("/optimizer/run")) {
      return route.fulfill({
        json: {
          city: "Bengaluru",
          empty: true,
          empty_reason: "No municipal repair candidates exist for Bengaluru.",
          requires_municipal_approval: true,
          constraints: { budget_inr: 500000, crews: 4, working_days: 7, crew_capacity: 28 },
          comparison: null,
          selected: [],
          unselected_high_risk: [],
          missing_estimate_items: [],
        },
      });
    }

    if (path.endsWith("/summary")) {
      return route.fulfill({
        json: {
          city: "Bengaluru",
          empty: false,
          empty_reason: null,
          total_records: allRecords.length,
          ward_aggregate_count: 0,
          ward_count: 2,
          category_count: 2,
          geolocated_count: allRecords.length,
          has_geo: true,
          total_sources: 1,
          verified_sources: 1,
          blocked_sources: 0,
          last_ingested_at: "2026-12-05T00:00:00Z",
          checked_at: "2026-12-05T00:00:00Z",
        },
      });
    }

    const ward = (p.get("ward") ?? "").toLowerCase();
    const cat = (p.get("category") ?? "").toLowerCase();
    const q = (p.get("q") ?? "").toLowerCase();
    const filtered = allRecords.filter((r) => {
      if (ward && r.ward.toLowerCase() !== ward) return false;
      if (cat && r.category.toLowerCase() !== cat) return false;
      if (q && !r.complaint_id.toLowerCase().includes(q) && !r.ward.toLowerCase().includes(q)) return false;
      return true;
    });

    if (path.endsWith("/analytics")) {
      return route.fulfill({
        json: {
          city: "Bengaluru",
          empty: filtered.length === 0,
          total_filtered: filtered.length,
          has_geo: filtered.length > 0,
          geolocated_count: filtered.length,
          geolocated_points: filtered.map((r) => ({
            record_uid: r.record_uid,
            complaint_id: r.complaint_id,
            category: r.category,
            ward: r.ward,
            status: r.status,
            lat: r.latitude,
            lon: r.longitude,
          })),
          by_category: [
            { label: "Roads", count: filtered.filter((r) => r.category === "Roads").length },
            { label: "Drains", count: filtered.filter((r) => r.category === "Drains").length },
          ].filter((x) => x.count > 0),
          by_status: [{ label: "Open", count: filtered.filter((r) => r.status === "Open").length }],
          by_ward: [
            { label: "Koramangala", count: filtered.filter((r) => r.ward === "Koramangala").length },
            { label: "Indiranagar", count: filtered.filter((r) => r.ward === "Indiranagar").length },
          ].filter((x) => x.count > 0),
          by_source: [{ label: "BBMP_GRIEVANCES_2025", count: filtered.length }],
          by_month: [{ month: "2025-02", count: filtered.length }],
          ward_aggregates: [],
        },
      });
    }

    if (path.endsWith("/records")) {
      const pageNum = Math.max(1, Number(p.get("page") ?? "1"));
      const pageSize = Math.max(1, Number(p.get("page_size") ?? "25"));
      const total = filtered.length;
      const totalPages = total ? Math.ceil(total / pageSize) : 0;
      const start = (pageNum - 1) * pageSize;
      return route.fulfill({
        json: {
          city: "Bengaluru",
          empty: total === 0,
          total,
          page: pageNum,
          page_size: pageSize,
          total_pages: totalPages,
          has_geo: total > 0,
          items: filtered.slice(start, start + pageSize),
          facets: {
            sources: ["BBMP_GRIEVANCES_2025"],
            categories: ["Drains", "Roads"],
            wards: ["Indiranagar", "Koramangala"],
            statuses: ["Closed", "Open"],
          },
        },
      });
    }

    if (path.endsWith("/export.csv")) {
      const header = "record_uid,city,municipality,source_id,complaint_id,category,subcategory,description,location,grievance_date,ward,status,latitude,longitude,ambiguous_match";
      const lines = filtered.map(
        (r) => `${r.record_uid},Bengaluru,BBMP,${r.source_id},${r.complaint_id},${r.category},${r.subcategory},,,${r.grievance_date},${r.ward},${r.status},${r.latitude},${r.longitude},false`,
      );
      return route.fulfill({
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": 'attachment; filename="municipal-records-bengaluru.csv"',
        },
        body: [header, ...lines].join("\n"),
      });
    }

    return route.continue();
  });

  await page.goto("/municipal");
  await expect(page.getByText("BBMP-001")).toBeVisible();
  const mapSection = page.getByLabel("Municipal grievance map");
  await expect(mapSection).toBeVisible();
  const mapBox = await mapSection.boundingBox();
  expect(mapBox?.height ?? 0).toBeGreaterThan(200);
  if (process.env.PW_SHOT_DIR) {
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(process.env.PW_SHOT_DIR, "municipal-populated.png") });
  }

  // Pagination: switch page size to 15 and advance to page 2
  await page.getByLabel("Rows").selectOption("15");
  await expect(page.getByText("Page 1 of 2 · 20 total records")).toBeVisible();
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByText("Page 2 of 2 · 20 total records")).toBeVisible();
  await expect(page.getByText("BBMP-016")).toBeVisible();
  await page.getByRole("button", { name: "Prev" }).click();
  await expect(page.getByText("Page 1 of 2 · 20 total records")).toBeVisible();

  // Filters: filter by ward Indiranagar (8 records -> 1 page)
  await page.getByLabel("Ward", { exact: true }).selectOption("Indiranagar");
  await expect(page.getByText("Page 1 of 1 · 8 total records")).toBeVisible();
  await expect(page.getByText("BBMP-013")).toBeVisible();

  // CSV export enabled and downloads filtered CSV
  const exportLink = page.getByRole("link", { name: "Export CSV" });
  await expect(exportLink).toHaveAttribute("aria-disabled", "false");
  const downloadPromise = page.waitForEvent("download");
  await exportLink.click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("municipal-records-bengaluru.csv");

  // Reset filters restores all 20 records
  await page.getByRole("button", { name: "Reset" }).click();
  await expect(page.getByText("Page 1 of 1 · 20 total records")).toBeVisible();
  expect(errors).toEqual([]);
});
