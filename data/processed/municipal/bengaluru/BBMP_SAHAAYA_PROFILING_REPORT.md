# BBMP Sahaaya 2.0 (`BBMP_SAHAAYA_GRIEVANCES`) — Phase 3 Full Dataset Profiling Report

- **Generated At (UTC):** `2026-12-04T23:26:03.475980+00:00`
- **Archive URL:** `https://github.com/Vonter/bbmp-citizen-grievances/archive/refs/heads/main.zip#bbmp-citizen-grievances-main/data/citizen-grievances.csv.gz`
- **License & Attribution:** ODC Open Database License (`ODbL`) — attribution and share-alike obligations apply.
- **Execution Mode:** Strict read-only streaming profiling in bounded chunks (`64 KiB`). Existing 200-record sample, source approvals, and Mangaluru workflows/storage remain untouched.

## 1. Dataset Overview & Streaming Performance

| Metric | Observed Value |
|---|---|
| Total Records | **1,230,890** |
| Compressed Archive Size | `28,800,264` bytes (`27.47 MiB`) |
| Malformed Column-Count Rows | `0` |
| Source Columns (`12`) | `Complaint ID`, `Category`, `Sub Category`, `Grievance Date`, `Zone Name`, `Ward Name`, `Grievance Mode`, `Grievance Status`, `Staff Remarks`, `Staff Name`, `Staff Designation`, `Rating` |
| Retained Safe Columns (`9`) | `Complaint ID`, `Category`, `Sub Category`, `Grievance Date`, `Zone Name`, `Ward Name`, `Grievance Mode`, `Grievance Status`, `Rating` |
| Excluded PII Columns (`3`) | `Staff Remarks`, `Staff Name`, `Staff Designation` |
| Earliest / Latest Raw Dates | `1900-01-01` to `2048-02-28` |
| Operational Date Span | `2020-02-08` to `2026-08-21` |
| Streaming Chunk Size | `65,536` bytes (`64 KiB`) |
| Download / Parse / Total Time | `26.483s` + `30.213s` = **`56.696s`** (`40,740.4` rows/sec) |
| Memory Usage | Start RSS: `60.52 MiB` · End RSS: `245.0 MiB` · Peak RSS: `245.0 MiB` |

### Column Schema, Data Types & Missing Values

| Column | Retained? | Inferred Type | Empty Rows | Placeholder Rows | Effective Missing % |
|---|---|---|---:|---:|---:|
| `Complaint ID` | Yes | `identifier / integer` | 0 | 0 | `0.0000%` |
| `Category` | Yes | `categorical / string` | 0 | 0 | `0.0000%` |
| `Sub Category` | Yes | `categorical / string` | 0 | 0 | `0.0000%` |
| `Grievance Date` | Yes | `date (YYYY-MM-DD)` | 0 | 0 | `0.0000%` |
| `Zone Name` | Yes | `categorical / string` | 587 | 0 | `0.0477%` |
| `Ward Name` | Yes | `categorical / string` | 0 | 0 | `0.0000%` |
| `Grievance Mode` | Yes | `categorical / string` | 587 | 224 | `0.0659%` |
| `Grievance Status` | Yes | `categorical / string` | 57 | 0 | `0.0046%` |
| `Staff Remarks` | **No (Excluded PII)** | `excluded_pii_text` | 22,999 | 52 | `1.8727%` |
| `Staff Name` | **No (Excluded PII)** | `excluded_pii_text` | 57 | 0 | `0.0046%` |
| `Staff Designation` | **No (Excluded PII)** | `excluded_pii_text` | 587 | 0 | `0.0477%` |
| `Rating` | Yes | `nullable_integer` | 1,190,790 | 0 | `96.7422%` |

## 2. Temporal Analysis

- **Missing Dates:** `0` (`0.0000%`)
- **Unparseable Format Dates:** `0`
- **Out-of-Range Anomaly Dates (`<2010` or `>2027`):** `474` (`1900-01` and `2048-02`)

| Year | Records | Share |
|---|---:|---:|
| `1900` | 47 | `0.004%` |
| `2020` | 91,620 | `7.443%` |
| `2021` | 103,504 | `8.409%` |
| `2022` | 118,394 | `9.619%` |
| `2023` | 119,140 | `9.679%` |
| `2024` | 207,016 | `16.818%` |
| `2025` | 342,560 | `27.830%` |
| `2026` | 248,182 | `20.163%` |
| `2048` | 427 | `0.035%` |

<details>
<summary>Complete Monthly Trends (81 months — machine-readable JSON saved to monthly_trends.json)</summary>

| Month | Count | MoM Delta |
|---|---:|---:|
| `1900-01` | 47 | — |
| `2020-02` | 6,704 | +6,657 |
| `2020-03` | 9,717 | +3,013 |
| `2020-04` | 4,962 | -4,755 |
| `2020-05` | 7,181 | +2,219 |
| `2020-06` | 9,011 | +1,830 |
| `2020-07` | 7,820 | -1,191 |
| `2020-08` | 7,837 | +17 |
| `2020-09` | 9,567 | +1,730 |
| `2020-10` | 11,340 | +1,773 |
| `2020-11` | 9,113 | -2,227 |
| `2020-12` | 8,368 | -745 |
| `2021-01` | 8,325 | -43 |
| `2021-02` | 8,151 | -174 |
| `2021-03` | 9,315 | +1,164 |
| `2021-04` | 7,367 | -1,948 |
| `2021-05` | 6,284 | -1,083 |
| `2021-06` | 8,225 | +1,941 |
| `2021-07` | 9,181 | +956 |
| `2021-08` | 8,355 | -826 |
| `2021-09` | 10,209 | +1,854 |
| `2021-10` | 10,472 | +263 |
| `2021-11` | 9,522 | -950 |
| `2021-12` | 8,098 | -1,424 |
| `2022-01` | 8,381 | +283 |
| `2022-02` | 7,544 | -837 |
| `2022-03` | 8,653 | +1,109 |
| `2022-04` | 6,985 | -1,668 |
| `2022-05` | 11,896 | +4,911 |
| `2022-06` | 11,520 | -376 |
| `2022-07` | 11,260 | -260 |
| `2022-08` | 11,669 | +409 |
| `2022-09` | 11,660 | -9 |
| `2022-10` | 10,667 | -993 |
| `2022-11` | 8,672 | -1,995 |
| `2022-12` | 9,487 | +815 |
| `2023-01` | 6,999 | -2,488 |
| `2023-02` | 7,145 | +146 |
| `2023-03` | 8,105 | +960 |
| `2023-04` | 5,902 | -2,203 |
| `2023-05` | 10,182 | +4,280 |
| `2023-06` | 10,953 | +771 |
| `2023-07` | 12,749 | +1,796 |
| `2023-08` | 12,584 | -165 |
| `2023-09` | 11,556 | -1,028 |
| `2023-10` | 11,711 | +155 |
| `2023-11` | 11,052 | -659 |
| `2023-12` | 10,202 | -850 |
| `2024-01` | 11,069 | +867 |
| `2024-02` | 12,133 | +1,064 |
| `2024-03` | 12,092 | -41 |
| `2024-04` | 10,953 | -1,139 |
| `2024-05` | 17,660 | +6,707 |
| `2024-06` | 20,345 | +2,685 |
| `2024-07` | 22,189 | +1,844 |
| `2024-08` | 20,935 | -1,254 |
| `2024-09` | 18,223 | -2,712 |
| `2024-10` | 24,094 | +5,871 |
| `2024-11` | 18,711 | -5,383 |
| `2024-12` | 18,612 | -99 |
| `2025-01` | 18,702 | +90 |
| `2025-02` | 17,957 | -745 |
| `2025-03` | 21,366 | +3,409 |
| `2025-04` | 21,656 | +290 |
| `2025-05` | 26,805 | +5,149 |
| `2025-06` | 32,158 | +5,353 |
| `2025-07` | 34,569 | +2,411 |
| `2025-08` | 46,548 | +11,979 |
| `2025-09` | 33,671 | -12,877 |
| `2025-10` | 28,897 | -4,774 |
| `2025-11` | 27,731 | -1,166 |
| `2025-12` | 32,500 | +4,769 |
| `2026-01` | 26,851 | -5,649 |
| `2026-02` | 28,305 | +1,454 |
| `2026-03` | 36,094 | +7,789 |
| `2026-04` | 33,646 | -2,448 |
| `2026-05` | 35,117 | +1,471 |
| `2026-06` | 34,606 | -511 |
| `2026-07` | 32,854 | -1,752 |
| `2026-08` | 20,709 | -12,145 |
| `2048-02` | 427 | -20,282 |

</details>

## 3. Ward Analysis

- **Unique Raw `Ward Name` Strings:** **`485`** (`0` empty rows).
- **Exact Punctuation / Case / Whitespace Collisions Detected:** `22` groups.

### Top 15 Wards by Complaint Volume

| Ward | Count | Share |
|---|---:|---:|
| `Jnanabharathi Ward` | 27,979 | `2.273%` |
| `Horamavu` | 27,213 | `2.211%` |
| `Rajarajeshwari Nagar` | 24,779 | `2.013%` |
| `Begur` | 24,682 | `2.005%` |
| `Bellandur` | 21,986 | `1.786%` |
| `Hemmigepura` | 21,505 | `1.747%` |
| `Thanisandra` | 21,267 | `1.728%` |
| `Jakkur` | 20,749 | `1.686%` |
| `Hoodi` | 18,400 | `1.495%` |
| `Uttarahalli` | 17,835 | `1.449%` |
| `Ullalu` | 16,622 | `1.350%` |
| `Ramamurthy Nagar` | 16,262 | `1.321%` |
| `Someshwara` | 16,182 | `1.315%` |
| `Doddanekkundi` | 15,940 | `1.295%` |
| `Vidyaranyapura` | 15,855 | `1.288%` |

### Proposed Canonical Ward Mapping (Manual Review Only — Uncertain Pairs Blocked)

| Variant A (Count) | Variant B (Count) | Action | Proposed Canonical | Confidence / Reason |
|---|---|---|---|---|
| `J.P.Nagar` (8,349) | `J.P Nagar` (34) | `merge_candidate` | `J.P. Nagar` | high (Punctuation/whitespace difference only) |
| `K.R.Market` (2,286) | `K.R Market` (25) | `merge_candidate` | `K.R. Market` | high (Punctuation/whitespace difference only) |
| `S.K.Garden` (1,521) | `S.K Garden` (10) | `merge_candidate` | `S.K. Garden` | high (Punctuation/whitespace difference only) |
| `A.Narayanapura` (4,163) | `A Narayanapura` (10) | `merge_candidate` | `A. Narayanapura` | high (Punctuation/whitespace difference only) |
| `Dr.Rajkumar Ward` (2,847) | `Dr Rajkumar Ward` (18) | `merge_candidate` | `Dr. Rajkumar Ward` | high (Punctuation/whitespace difference only) |
| `J.P.Park` (3,219) | `J.P PARK` (12) | `merge_candidate` | `J.P. Park` | high (Punctuation/casing difference only) |
| `Chowdeshwari Ward` (2,630) | `Chowdeshwari ward` (10) | `merge_candidate` | `Chowdeshwari Ward` | high (Casing difference only) |
| `Jnanabharathi Ward` (27,979) | `Jnana Bharathi Ward` (73) | `merge_candidate` | `Jnanabharathi Ward` | high (Word spacing variant) |
| `Rajarajeshwari Nagar` (24,779) | `Rajarajeshwari Nagara` (109) | `merge_candidate` | `Rajarajeshwari Nagar` | high (Trailing transliteration vowel (-a)) |
| `Begur` (24,682) | `Beguru` (25) | `merge_candidate` | `Begur` | high (Trailing transliteration vowel (-u)) |
| `Bellandur` (21,986) | `Bellanduru` (10) | `merge_candidate` | `Bellandur` | high (Trailing transliteration vowel (-u)) |
| `Ullalu` (16,622) | `Ullal` (53) | `merge_candidate` | `Ullalu` | high (Trailing transliteration vowel (-u)) |
| `Doddanekkundi` (15,940) | `Dodda Nekkundi` (20) | `merge_candidate` | `Doddanekkundi` | high (Word spacing variant) |
| `Kottigepalya` (13,735) | `Kottegepalya` (49) | `merge_candidate` | `Kottigepalya` | high (Vowel transliteration variant) |
| `Chikpete` (8,376) | `Chickpete` (41) | `merge_candidate` | `Chikpete` | high (Spelling variant) |
| `Anjanapur` (8,317) | `Anjanapura` (68) | `merge_candidate` | `Anjanapur` | high (Trailing transliteration vowel (-a)) |
| `Attiguppe` (6,613) | `Attigupe` (32) | `merge_candidate` | `Attiguppe` | high (Single/double consonant variant) |
| `Katriguppe` (4,734) | `Kathriguppe` (49) | `merge_candidate` | `Katriguppe` | high (t/th transliteration variant) |
| `Marathalli` (4,518) | `Marathahalli` (15) | `merge_candidate` | `Marathahalli` | high (Missing -ha syllable) |
| `Chamrajpet` (3,880) | `Chamarajpet` (15) | `merge_candidate` | `Chamrajpet` | high (Medial vowel omission) |
| `Domlur` (3,714) | `Domluru` (21) | `merge_candidate` | `Domlur` | high (Trailing transliteration vowel (-u)) |
| `Nagapura` (4,883) | `Nagavara` (4,596) | `keep_separate` | `DO_NOT_MERGE` | distinct_wards (False positive: distinct BBMP wards) |
| `Shiva Nagar` (2,623) | `Shivaji Nagar` (2,594) | `keep_separate` | `DO_NOT_MERGE` | distinct_wards (False positive: distinct BBMP wards) |
| `Kodigehalli` (9,233) | `Kodihalli` (23) | `keep_separate` | `DO_NOT_MERGE` | distinct_wards (False positive: distinct Bengaluru localities) |

## 4. Category & Infrastructure Problem Analysis

- **Unique Categories:** `32` (`0` empty).
- **Unique `(Category, Sub Category)` Pairs:** `207`.

| Category | Count | Share |
|---|---:|---:|
| `Electrical` | 429,277 | `34.875%` |
| `Solid Waste (Garbage) Related` | 361,295 | `29.352%` |
| `Road Maintenance(Engg)` | 175,522 | `14.260%` |
| `Forest` | 57,769 | `4.693%` |
| `veterinary` | 51,953 | `4.221%` |
| `Health Dept` | 42,281 | `3.435%` |
| `E khata / Khata services` | 24,992 | `2.030%` |
| `Road Infrastructure` | 20,174 | `1.639%` |
| `Others` | 13,634 | `1.108%` |
| `Storm  Water Drain(SWD)` | 8,589 | `0.698%` |
| `Revenue Department` | 8,435 | `0.685%` |
| `Town Planning` | 6,613 | `0.537%` |
| `Parks and Play grounds` | 6,105 | `0.496%` |
| `Advertisement` | 5,409 | `0.439%` |
| `Markets` | 3,980 | `0.323%` |
| `Sanitation` | 3,568 | `0.290%` |
| `Lakes` | 3,192 | `0.259%` |
| `CORONA COVID19` | 2,044 | `0.166%` |
| `Water Crisis` | 1,147 | `0.093%` |
| `Traffic Engineer Cell (TEC)` | 1,006 | `0.082%` |

### Top 15 Infrastructure / Grievance Subcategories

| Category | Sub Category | Count |
|---|---|---:|
| `Electrical` | `Street Light Not Working` | 406,107 |
| `Solid Waste (Garbage) Related` | `Garbage dump` | 138,009 |
| `Solid Waste (Garbage) Related` | `Garbage vehicle not arrived` | 134,416 |
| `Road Maintenance(Engg)` | `Potholes` | 49,308 |
| `Road Maintenance(Engg)` | `Road side drains` | 34,321 |
| `Solid Waste (Garbage) Related` | `Sweeping not done` | 31,893 |
| `Forest` | `obstructions Branches / Trees.` | 27,855 |
| `Forest` | `Removal of dead/fallen trees` | 26,660 |
| `Road Maintenance(Engg)` | `Debris Removal / Construction Material` | 24,784 |
| `Road Maintenance(Engg)` | `footpath encroachment` | 20,396 |
| `Road Infrastructure` | `Road Infrastructure` | 20,173 |
| `veterinary` | `Stray dog related complaints` | 16,065 |
| `Health Dept` | `Dengue positive` | 14,470 |
| `Road Maintenance(Engg)` | `Road cutting` | 13,854 |
| `Others` | `Others` | 13,633 |

## 5. Status Analysis

- **Missing Status Rows:** `57` (`0.0046%`).

| Status | Count | Share |
|---|---:|---:|
| `Closed` | 1,118,036 | `90.832%` |
| `Registered` | 56,494 | `4.590%` |
| `Non Relevant` | 26,929 | `2.188%` |
| `Rejected` | 16,803 | `1.365%` |
| `Resolved` | 6,953 | `0.565%` |
| `ReOpen` | 4,020 | `0.327%` |
| `In Progress` | 1,076 | `0.087%` |
| `Long Term Solution` | 522 | `0.042%` |
| `[EMPTY]` | 57 | `0.005%` |

## 6. Duplicate Analysis

- **Unique `Complaint ID`s:** **`1,230,890`**
- **Duplicate `Complaint ID`s:** `0`
- **Missing `Complaint ID`s:** `0`
- **Total `(Ward, Category, Date)` Buckets:** `1,204,489`
- **Buckets Containing Multiple Distinct `Complaint ID`s:** **`17,877`** (`44,278` rows; max `82` complaints in a single ward/category/date bucket). Never merge on `(ward, category)` or `(ward, category, date)` alone.

## 7. Geographic Analysis

- **Coordinate Columns in Source:** `0` (`0.0%` geolocated).
- **Bengaluru/BBMP Boundary Files in Repository:** `0` (existing `data/seed/zones.geojson` contains Mangaluru demo zones only).
- **Spatial Feasibility:** Dataset contains 0 latitude/longitude columns. No official BBMP ward boundary GeoJSON or local geocoder exists in the repository (data/seed/zones.geojson is Mangaluru demo zones only).

## 8. Privacy & Isolation Audit

- **Excluded Staff PII Columns:** `Staff Remarks`, `Staff Name`, `Staff Designation`
- **Inline PII Hits Across Retained Columns (`9` columns, `1,230,890` rows):** **`0`** (email hits: `0`, phone hits: `0`).
- **Preserved Controlled Sample Check:** `complaints.json` count = `200`, excluded staff fields present = `0`, Mangaluru processed records = `0`.

## 9. Limitations & Recommendations

1. **Dedicated Indexed Storage Before Full Ingestion:** Replace single-file `complaints.json` with a separate Bengaluru SQLite/DuckDB store before loading 1.23M+ rows; keep `data/infrapath.db` strictly isolated for Mangaluru.
2. **Outlier Date Quarantine:** Flag or filter `1900-01` (`47` rows) and `2048-02` (`427` rows) from trend charts.
3. **Conservative Ward Canonicalization:** Use manual review before normalizing minor punctuation/transliteration variants among the `485` ward labels, and never fuzzy-merge distinct wards (`Nagapura`/`Nagavara`, `Shiva Nagar`/`Shivaji Nagar`, `Kodigehalli`/`Kodihalli`).
4. **Category Normalization & Infrastructure Filtering:** Clean casing (`veterinary`) and extra spaces (`Storm  Water Drain(SWD)`) and add an `infrastructure_relevant` facet.
5. **Spatial Visualization Constraint:** Do not fabricate coordinates; display ward-level rankings or join official BBMP ward boundaries only when obtained externally.

## 10. Machine-Readable Aggregate Artifacts

- `monthly_trends.json` — yearly and 81-month trend series.
- `ward_statistics.json` — unique ward counts, all raw ward volumes, collision groups, and canonical review mapping.
- `category_statistics.json` — full category distribution and top category/subcategory counts.
- `status_statistics.json` — raw status counts, grouped summary, and grievance mode counts.
- `data_quality_metrics.json` — column missing percentages, duplicate stats, geographic assessment, privacy audit, and streaming performance metrics.
