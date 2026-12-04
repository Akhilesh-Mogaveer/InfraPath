# F7 status (override ledger, council justification PDF) and F5 verification

Owner: F7, plus responsibility for F5 working correctly. F1/F2, F3, F4 and F6 outputs are read, not changed.

## Audit before changes

| # | Item | Status | Where (file · function) | Gap |
|---|------|--------|-------------------------|-----|
| A1 | "Override rank" in asset panel and on each Work package row | Partial | `frontend/src/components/AssetPanel.tsx` · `OverrideForm` | Panel only; no action on Planner rows. |
| A2 | Form fields: ID and name, current rank, index and band, new rank, reason, approver (3 roles), optional package link | Partial | `AssetPanel.tsx` · `OverrideForm` | No index/band, approver list has 5 entries, no package link. |
| A3 | Client and server validation; only Engineer or Commissioner may override | Partial | `backend/app/main.py` · `post_override` | Reason and approver checked server-side; no role check (role is UI-only). |
| A4 | Re-render, "Overridden" tag with reason, approver, time; toast with OVR id | Partial | `frontend/src/components/Queue.tsx` · `OverrideTag` | Tag shows reason and approver, not time or ID; no toast. |
| A5 | Score untouched; computed_rank and final_rank in queue API | Partial | `backend/app/core.py` · `recompute` | Score untouched; ranks exposed as `base_rank` and `rank`. |
| B1 | `override_ledger` table with OVR ids, original priority/index, policy version, actor role, package, hash chain | Missing | `backend/app/repository.py` · `overrides` | Integer ids, no original score, no role, no package, no hashes. |
| B2 | Append-only in app and DB (Postgres trigger, SQLite rule) | Partial | `main.py` | No update/delete endpoints; nothing at DB or repository level. |
| B3 | SHA-256 chain, `GET /overrides/verify`, "Ledger intact" line | Missing | — | — |
| B4 | Revert is a new entry | Missing | — | — |
| B5 | Ledger table: ID, time, asset, ranks, reason, approver, version; newest first; filters; CSV | Partial | `frontend/src/pages/Policy.tsx` | Newest first; no filters, no CSV, no version column. |
| C1 | `policy_versions` with weights, previous weights, threshold, updated_by, note, created_at; never overwritten | Partial | `repository.py` · `policy_versions` | No previous weights or threshold column; nothing stops an update. |
| C2 | New version on save, diff, rank-change preview | Done | `main.py` · `put_policy`, `preview_policy`; `Policy.tsx` | Diff labels read "flood risk 1 → 1.3"; spec wants "Flood risk 1.00 → 1.30". |
| C3 | Score, package, override and PDF record the policy version | Partial | `core.py`, `main.py` | Package, override and PDF do; queue items do not carry it. |
| C4 | Version timestamps in real IST time | Done | `core.py` · `reset` (v1 carries reset time); `format.ts` · `dateTime` | Fixed in the polish pass; covered by a new test. |
| D | Council justification PDF, 11 sections, footer, summary variant | Partial | `backend/app/pdf.py` · `build_pdf` | ReportLab, 4 sections; no ranking comparison, allocation, rain, sign-off or summary variant; methodology text is stale. |
| E1 | CBC knapsack, 3 s limit, greedy fallback, method and time shown | Done | `backend/app/engine/optimizer.py` · `solve`, `greedy`; `Planner.tsx` | — |
| E2 | FCFS from the same data and budget | Done | `optimizer.py` · `fcfs` | — |
| E3 | Per-zone cap (default 40 %), editable, shown in PDF | Partial | `optimizer.py`, `Planner.tsx` | Not printed in the PDF. |
| E4 | Overrides into the top ranks are must-include; "Included by override OVR-xxxx" | Partial | `core.py` · `optimize` | Any upward override is forced, all-or-nothing; no label. |
| F | Exactly one seeded override: OVR-0001, R-1890, rank 2 → 1, Dasara, Commissioner | Partial | `core.py` · `_seed_override` | Seeds a different road (R-795, 14 → 4). |
| G | Tests and verification | Partial | `backend/tests/test_api.py` | Reason length only. |

## After changes

| # | Item | Status | Where (file · function) |
|---|------|--------|-------------------------|
| A1 | "Override rank" in asset panel and on each Work package row | Done | `frontend/src/components/OverrideForm.tsx` (shared); `AssetPanel.tsx`; `pages/Planner.tsx` · `OverrideDialog` and the row "Override" button. |
| A2 | Form fields | Done | `OverrideForm.tsx`: ID and name, current rank, index and band, new rank (1 to queue length), reason (15+), approver (Commissioner, Executive Engineer, Ward Engineer), optional work package from `GET /api/packages`. |
| A3 | Validation and roles | Done | Client: `OverrideForm.tsx` inline errors, nothing sent until valid. Server: `main.py` · `_check_actor` (403 unless engineer or commissioner; 422 for reason, approver) and `core.py` · `_append_override` (422 for rank out of range). Citizens never see the form. |
| A4 | Re-render, tag, toast | Done | `Queue.tsx` · `OverrideTag` (reason, approver, recorder, IST time, OVR id, policy version on hover and focus); `components/Toast.tsx` shows "Audit record OVR-0002 created." |
| A5 | Score untouched; computed_rank and final_rank | Done | `core.py` · `recompute`; `GET /api/queue` items carry `computed_rank`, `final_rank`, `policy_version`. |
| B1 | `override_ledger` table | Done | `backend/app/repository.py` · `override_ledger`, `append_ledger` (OVR-%04d, original rank, priority and index, policy version, actor role, package, prev_hash, entry_hash). |
| B2 | Append-only in DB and app | Done | `repository.py` · `_guard_ddl` (Postgres plpgsql trigger; SQLite `RAISE(ABORT)` triggers), `update_row`, `delete_rows`, `add`. |
| B3 | SHA-256 chain, verify endpoint, "Ledger intact" | Done | `repository.py` · `entry_hash`, `verify_ledger`; `GET /api/overrides/verify`; `Policy.tsx` "Ledger intact · N entries verified". |
| B4 | Revert is a new entry | Done | `core.py` · `revert_override`; `POST /api/overrides/{id}/revert`; `Policy.tsx` · `RevertForm`. |
| B5 | Ledger table, filters, CSV | Done | `Policy.tsx` · `LedgerRow` (ID, IST time, hash prefix, asset, original → new, reason, approver, recorder, policy version), newest first, asset and approver filters; `GET /api/overrides/export.csv`. |
| C1 | `policy_versions` | Done | `repository.py` · `policy_versions` (weights_json, previous_weights_json, rain_threshold_mm, updated_by, note, created_at), `add_policy_version`; append-only like the ledger. |
| C2 | New version, diff, preview | Done | `main.py` · `_versions` (`diff_text` "Flood risk 1.00 → 1.30"), `put_policy`, `preview_policy`; `Policy.tsx`. |
| C3 | Version recorded everywhere | Done | Queue items, packages (`policy_version`), ledger entries and the PDF. |
| C4 | IST timestamps | Done | `format.ts` · `dateTime`; PDF and CSV print IST. |
| D | Council justification PDF | Done | `backend/app/pdf.py` · `build_pdf`, `SECTIONS` (11 sections), `SUMMARY_SECTIONS`; `GET /api/export/justification.pdf?packageId=&variant=summary`. ReportLab (DECISIONS 60). |
| E1 | CBC with 3 s limit and greedy fallback, method and time shown | Done | `optimizer.py` · `solve`; `Planner.tsx` "Solved by exact optimisation (CBC) in 0.35 s". |
| E2 | FCFS comparison | Done | `optimizer.py` · `fcfs`; Planner and PDF section 2. |
| E3 | Zone cap, editable, in PDF | Done | `Planner.tsx` field; PDF section 1 and the dashed cap line in section 6. |
| E4 | Must-include, "Included by override" | Done | `core.py` · `optimize` (`must_include`, `included_by`); `Planner.tsx`; PDF section 3. DECISIONS 65. |
| F | One seeded override | Done | `core.py` · `SEED_OVERRIDE`, `_seed_override`: OVR-0001, R-1890 Kottara Chowki, 2 → 1, Dasara, Commissioner. |
| G | Tests and verification | Done | `backend/tests/test_f7.py`; `frontend/e2e/f7.spec.ts`. |

## Verification

- `pytest`: 68 passed. The 16 new tests in `test_f7.py` cover:
  - 422 without a reason or approver, or with a rank out of range;
  - 403 for the citizen role;
  - UPDATE and DELETE rejected in SQL and in the repository;
  - the chain verifies, and a row edited with raw access is reported;
  - a revert is a new entry;
  - filters and CSV;
  - a policy save adds a version and leaves the old row unchanged;
  - the score is unchanged after an override;
  - every PDF section heading, the footer and the summary variant;
  - budget, crew and zone caps at three settings;
  - must-include;
  - the seed.
- Older tests changed only where the seed changed them: reason text, approver names, `actor_role`, and the rain story now read D-14's computed rank (DECISIONS 64).
- Playwright `frontend/e2e/f7.spec.ts` passes:
  1. Opens D-14 and checks validation, then overrides it to rank 1.
  2. Checks the toast "Audit record OVR-0002 created." and the tag tooltip.
  3. Checks that the citizen view has no override action.
  4. Checks the ledger: "Ledger intact · 2 entries verified", newest first, filters.
  5. Computes the ₹15 lakh / 4 crews / 7 days package and checks "Included by override OVR-0002".
  6. Checks the row override dialog linked to the package.
  7. Exports the full and summary PDFs.
- The output is in `docs/screens/f7/`:
  - screenshots 01–05;
  - `justification.pdf` (11 pages);
  - `justification-summary.pdf` (2 pages);
  - PNG renders of page 1 and the overrides page.
- `demo.spec.ts` and `f3_f6.spec.ts` still pass after the same seed-related updates.
- The production build is clean.
- The Postgres trigger DDL is written but was not exercised: no Postgres is available on this machine. The SQLite triggers are tested.

## Commissioner home and Policy tabs (added after review)

- `frontend/src/pages/Home.tsx` at `/today`:
  - "Waiting for you": the latest package with sign-off, PDF and summary actions, plus overrides since the last review.
  - Most urgent jobs.
  - What is changing.
- `backend/app/main.py`:
  - `GET /api/packages/latest`;
  - `POST /api/packages/{id}/signoff` (commissioner only, once per package).
  - The PDF sign-off section prints the in-app sign-off.
- `frontend/src/pages/Policy.tsx` has three tabs: Weights, Version history and Override ledger.
- Tests:
  - `test_f7.py::test_signoff_is_commissioner_only_and_once`;
  - `f7.spec.ts` checks the home page, sign-off and "Mark as reviewed", with screenshots 06 and 07.
  - `pytest` 69 passed; all three Playwright specs pass; the build is clean.
