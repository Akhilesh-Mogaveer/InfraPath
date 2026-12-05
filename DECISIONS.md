# Decisions and assumptions

Every judgment call made while building InfraPath, in the order it came up.

## Environment and tooling

1. **No Docker on the build machine.** The SQLite + Shapely fallback is the default (`DATABASE_URL` unset). `docker-compose.yml` runs the same API against the PostGIS image (`DATABASE_URL=postgresql+psycopg://…`). Both backends run through one SQLAlchemy repository (`backend/app/repository.py`).
2. **Spatial work runs in Shapely in both backends.** Snapping, proximity and zone membership use in-process STRtree indexes on a local metric projection, not PostGIS SQL. With about 8,000 assets this takes milliseconds, and the two backends then give identical results. PostGIS holds the mutable records only.
3. **`make` is not installed on Windows.** `make dev` exists for macOS and Linux. The cross-platform equivalent is `npm run dev` at the repo root, which runs the backend and frontend together through `concurrently` and `scripts/run-backend.mjs`.
4. **Python 3.13 locally, 3.11 in Docker.** The code is compatible with both.
5. **PuLP is pinned to 2.9.0.** PuLP 4 replaced its modelling API (no `LpVariable(cat=…)`, no `LpStatus`). 2.9 ships the CBC binary the brief asks for. HiGHS is used if CBC is missing; greedy value-per-rupee is used if both fail or the solve exceeds 3 s.
6. **The justification PDF uses ReportLab, not WeasyPrint.** WeasyPrint needs GTK and Pango native libraries, which are unreliable on Windows venue laptops. The PDF embeds IBM Plex Sans and Plex Mono (SIL OFL, in `backend/app/fonts/`).
7. **All API routes are under `/api`** (for example `GET /api/queue`). The web dev server proxies `/api` to port 8000. The brief's endpoint list is implemented exactly, with this prefix.
8. **Overpass was unreachable from this network** (`overpass-api.de` timed out; both mirrors returned a server error). `data/scripts/fetch_osm.py` tries Overpass first, then falls back to the official OSM editing API (`/api/0.6/map`) in 0.01° tiles, filtering for the same tags locally. The output is committed in `data/seed/osm/`.

## Geography

9. **Demo zones are Voronoi cells around approximate locality centres**, clipped to 1.15 km circles. They are labelled "demo zones" everywhere, never ward boundaries.
10. **OSM tags no streetlights here** (0 `highway=street_lamp` nodes). Poles are placed every 35 m, offset 7 m, along trunk, primary and secondary roads.
11. **OSM tags only 19 waterways in the area.** Those are kept as drain reaches. Roadside drains are generated 9 m off every trunk, primary, secondary and tertiary road in 100 m reaches.
12. **No water mains are mapped in OSM.** Water lines are generated 6 m off collector and larger roads, in 120 m segments.
13. **Public buildings** are OSM footprints tagged as schools, hospitals, government or civic buildings, markets and similar, at least 120 m² in area.
14. **Flood-prone pockets** are synthetic circles at Pumpwell junction, Kottara Chowki, the Kudroli low-lying lanes and a Bikarnakatte dip. They are placed where the city is known to flood, but they are not surveyed polygons.
15. **"Hospital" means anything OSM tags `amenity=hospital|clinic` or `healthcare=hospital`.** One such feature near Pumpwell is named "Nitte Education International", and the reason line uses the OSM name as tagged.

## Synthetic layer

16. **Seed 42 with numpy's PCG64.** The build is byte-identical on every run.
17. **Report timestamps are stored as ages** (hours before now) and rebased to the current time on every reset, so "last 60 days" always holds.
18. **Seeded reports carry no images**, to avoid stock or fake imagery. They hold a perceptual-hash value and a "photo on file" flag. Uploaded photos are stored and shown.
19. **Seeded stories and how they are engineered** (all checked in `backend/tests/test_stories.py`):
    - **D-14** is the Pumpwell drain reach inside the flood pocket with a hospital-tagged facility within 200 m: condition 15/100, 11 corroborating reports. It starts at **#2** and becomes **#1** under heavy rain.
    - A **Kottara Chowki road segment** (`R-1890`) is #1 before rain. Its rain sensitivity is 0.7 against 1.0 for drains, so rain lifts D-14 above it. This makes the rain moment visible in the demo.
    - **Kudroli**: condition is biased low (drains mean 24/100) and complaint propensity is 0.08×. It comes out at risk percentile 1.0 and complaint percentile 0.0, so Q = 1.0.
    - **Kodialbail**: complaint propensity 4.5× on mostly sound assets. It has the highest complaint rate, Q = 0, and at most 2 of the top 20.
    - **Spam**: 30 near-identical reports in 25 minutes on a healthy streetlight in Kankanady (`L-660`), with a duplicate photo hash, poor GPS and new or flagged reporters. Their combined trust is about 3, and the light ranks near the bottom of the queue.

## Scoring model

20. **Condition is a 0–100 index (100 = as new).** PoF = 1 + 4 × (0.50 condition deficit + 0.20 age against design life + 0.15 inspection gap, capped at 2 years + 0.15 past failures, capped at 5).
21. **CoF = 1 + 4 × exposure × (0.1 + 0.9 × type criticality).** Exposure is 0.40 usage + 0.33·safety × proximity to facilities + 0.27 flood zone, capped at 1. Making criticality a multiplier, not a term in an average, is deliberate. Without it, cheap streetlight jobs swamped the optimizer because a pole scored as if it served a whole road. The safety weight scales its term without renormalising, so raising it can only raise CoF (there is a test for this).
22. **Streetlight usage is a third of the road's usage**, since one pole lights about 35 m of street.
23. **Contribution percentages are shares of log(Priority).** The score is a product, so log-shares add up exactly to 100 %.
24. **Reason lines** are fixed templates over the three largest contributions, plus a fourth if it is at least 12 %, in a fixed order: condition, consequence, monsoon, evidence, equity.
25. **D (delay and monsoon risk)**: when any forecast day reaches 25 mm or more, D equals the rain sensitivity from the brief (water lines are set at 0.2, which the brief doesn't list). Otherwise D = 0.25 × sensitivity × forecast ÷ threshold.
26. **Trust components** are weighted 0.20 GPS, 0.25 photo, 0.20 severity, 0.20 reporter, 0.15 time. The severity component is model confidence × min(1, severity ÷ 4), so a confident "no defect" does not earn trust. New reporters score 0.3, flagged reporters 0.05, and repeat-valid reporters 0.55 + 0.09 per earlier valid report. The time component is 1 ÷ (1 + 0.6 × other reports on the same case within ±10 minutes).
27. **Asset evidence E** combines the summed trust of all the asset's open cases (a case is open if its last report is within 60 days).
28. **Q compares structural risk with complaints.** Zone risk is the mean of PoF × CoF across all assets in the zone, so it ignores both citizen evidence (which would make the comparison circular) and the rain forecast (a three-day forecast should not change which wards are neglected). Complaint rate is reports per asset over the last 60 days. Silent wards are the same with or without rain; a test checks this. Q is continuous: every zone gets max(0, risk pct − complaint pct), not only silent ones, and the equity factor is capped at ×1.25 so it can correct for silence but never outweigh condition or consequence. "Silent ward" (Q > 0.25) is a label only.
29. **Queue membership**: condition below 30 or an open case. This gives about 670 assets.
30. **Risk classes on priority**: under 8 Low, 8–16 Moderate, 16–25 Elevated, 25–85 High, 85 or more Severe. These same five classes appear on the map, bars, badges and PDF.
31. **Delay curves**: condition loss per day is drain 0.30, road 0.22, water 0.15, streetlight 0.08 and building 0.06. Under monsoon, drains and roads lose condition × (1 + days/20). Expected damage escalates by 1 + accel × overlap × (days/30)^1.5, with accel 1.4 for drains, 0.5 for flood-zone roads and less for other types, and overlap 1 with rain or 0.3 without. Under rain, D-14 crosses into Severe between day 10 and day 15.

## Optimizer

32. **Value per job is priority × risk reduction** (drain 0.85, road 0.80, water 0.85, streetlight 0.95, building 0.70) × (median cost ÷ cost)^w_cost. "Risk removed" is always reported without the cost term, so it compares directly with FCFS.
33. **The cost-efficiency weight defaults to 0** (pure risk removed). Higher values favour cheaper jobs at equal value.
34. **FCFS** funds open complaints in the order of their first report until money or crew time runs out. Assets nobody reported are never funded under FCFS.
35. **Jobs moved up by an override are forced into the package** when they fit. The PDF marks them.
36. **Job costs** are synthetic, scaled by condition deficit and segment size. A 100 m drain reach costs about ₹1 lakh to desilt, a road segment ₹1–3 lakh to patch, and a streetlight ₹25–50 k for luminaire, driver and cable. Every job has a minimum of half a crew-day.

## Product and UI

37. **No login.** Overrides and policy versions are attributed to the role chosen in the header (Engineer or Commissioner). Approvers are role titles, not people's names, so no fake people appear.
38. **The citizen form starts with the pin at Pumpwell junction** for demo convenience. "Use my location" and dragging work as usual.
39. **A reporter's identity** is an anonymous device token in `localStorage`. It is used only for reporter history, and it is never returned by `/api/track/:caseId`.
40. **Provisional assets** (`P-001` and up) are created when no asset of the right type is within its radius. They are drawn with a blue outline ring and labelled "Provisional asset".
41. **Basemap**: OpenFreeMap Positron (no key), then OSM raster tiles desaturated to 10 %, then plain paper when offline. Our data layers always render because they come from the local API.
42. **Offline**: the app needs only the local API. The rain forecast falls back from live to cached (`data/cache/weather.json`) to unavailable, and the demo's simulated rain needs no network at all.
43. **Accent colour** is deep civic blue `#1F4E6B`. Contribution factors use ink greys for condition and consequence, blue for evidence, pale blue for monsoon, and an olive hatch for equity. The equity hatch is the same pattern that marks silent wards on the map, so one visual idea means one thing everywhere.
44. **Figures and IDs use IBM Plex Sans with tabular numerals.** Plex Mono appears only in the PDF tables, where column alignment matters most.
45. **The app has a minimum width of 1100 px for staff screens.** It is a desk tool. The citizen pages are mobile-first, starting at 390 px.
46. **The Vite dev server excludes `maplibre-gl` from dependency pre-bundling.** MapLibre 6 resolves its worker relative to its own module URL, and pre-bundling breaks that path.
47. **The forecast never blocks a request.** It is fetched once at startup. After 30 minutes the cached value is still served while a background thread refreshes it, and the city is re-scored only if the refreshed forecast differs. Demo reset and the rain toggle leave the cache alone, so a reset takes about 0.2 s whatever the network.
48. **Per-zone budget cap, default 40 %.** The optimizer adds one constraint per zone: Σ cost of that zone's jobs ≤ cap × budget. Jobs forced in by an override count against the cap but may exceed it. FCFS is left uncapped because it models what happens today. With the defaults no zone exceeds 33 %.
49. **Demo mode** (`INFRAPATH_DEMO`, on by default) resets with simulated heavy rain on, so the rain banner and escalated drains show on first load, and shows a "Use sample photo" link on the citizen form. Tests run with it off, so the stories are asserted from the dry-weather baseline; a separate test covers demo mode.
50. **One seeded override.** Reset records OVR-0001: road segment R-1890, Kottara Chowki, rank 2 → 1, "Moved up for the Dasara procession route on Saturday", approved by the Commissioner, 26 hours earlier (superseded by 64).
51. **The initial policy version carries the reset time** (it was backdated 61 days, which showed as an October date). All times display in Asia/Kolkata.
52. **Policy preview** scores the city under the unsaved weights (about 150 ms, nothing stored) and reports how many jobs change rank and which.
53. **Map**: zone borders are only the edges zones share (no outer arcs), flood-prone pockets are a light fill, basemap place labels that repeat a zone name are hidden, line widths scale exponentially with zoom, and below zoom 14 only Elevated and above are drawn. The selected asset gets an ink casing and a label such as "D-14 · 59.7". The Planner numbers its jobs on the map in package order.
54. **Priority index 0–100.** The raw priority stays for ranking; the headline is raw ÷ theoretical maximum × 100, where the maximum is 25 × (1 + w_e) × (1 + w_d) × min(1.25, 1 + w_q). At default weights the maximum is exactly 100, so the index equals the raw score. Risk bands (8 / 16 / 25 / 85) are read on the index everywhere, so a band means the same thing under any policy.
55. **PoF and CoF are additive points.** PoF = 1 + 4 × Σ weight × sub-score over condition 0.4, damage severity 0.15, age 0.15, inspection 0.15, failures 0.15. Damage severity is the mean photo severity of trusted reports on open cases, or the condition survey when no photo exists. CoF exposure = importance 0.3, population 0.15, sensitive facility 0.3 × safety, flood zone 0.25, capped at 1 and scaled by type criticality. Each sub-factor is shown with its points, and the points sum to PoF − 1 and CoF − 1.
56. **Drain-to-road cascade.** A drain with PoF ≥ 4 (compared at the two decimals the panel shows) adds 0.5 to the PoF of every road segment within 30 m, capped at 5. Pairs are found once from static geometry. The road's PoF list shows "Raised by blocked drain D-xx".
57. **Per-zone forecast.** One Open-Meteo call per zone centroid, run in parallel, cached 30 minutes in memory and in `data/cache/weather_zones.json`. A failed fetch keeps the last value (marked cached); with no cache the zone reads 0 mm and the Briefing shows "Forecast unavailable". The banner's city row is the wettest zone on each day.
58. **D and the threshold.** D = s × min(1, rain ÷ 2T) at or above the threshold T, and s × 0.1 × rain ÷ T below it. T is a versioned policy setting (default 25 mm/day). Sensitivities, the demo preset (18 / 41 / 33 mm) and the growth rates live in `backend/app/config/monsoon.json`. "Escalated" means a queued drain or low-lying road (sensitivity ≥ 0.5) in a zone whose forecast reaches T. A streetlight can never be escalated.
59. **Cost of delay is a stated assumption.** Projected index = min(100, index today × (1 + rate × t)), rate per type per day, × (1 + D) for drains and flood-prone roads while rain is forecast in their zone. It replaces the earlier super-linear curve so every number on the chart can be traced to one line of config.
60. **PDF renderer: ReportLab, not WeasyPrint.** WeasyPrint needs the GTK/Pango runtime, which is not installable on the Windows build machine without system changes. ReportLab is pure Python and embeds IBM Plex directly. Output: A4, tabular numerals, ink only plus the risk scale, "InfraPath · Mangaluru · Package PK-xxxx" and "Page n of N" on every page. `?variant=summary` prints sections 1, 2, 3 and 8 in about 2 pages.
61. **Override ledger is append-only at three levels.** The database refuses UPDATE and DELETE on `override_ledger` and `policy_versions` (a plpgsql trigger on Postgres, `RAISE(ABORT)` triggers on SQLite); the repository's `update_row`, `delete_rows` and `add` refuse them too, so the rule holds on a database without triggers. A reversal is a new entry of kind "revert" whose reason starts "Reverted OVR-xxxx".
62. **Hash chain.** entry_hash = SHA-256 of the canonical JSON of the entry's fields, including prev_hash; the first entry links to 64 zeros. Appending runs in one transaction. `GET /api/overrides/verify` recomputes every hash and reports the first entry that does not match. It detects edits made with raw database access; it does not stop someone who rewrites the whole chain, which needs an external anchor (out of scope).
63. **Demo reset truncates the ledger.** Postgres uses TRUNCATE (row triggers do not fire on it); SQLite drops and recreates the two tables with their guards. A production deployment would not expose demo reset.
64. **Overrides change the final order only.** The computed score, index and computed rank are never edited; the queue API returns both `computed_rank` and `final_rank`. The latest active entry per asset wins. Under the demo's simulated rain D-14 tops the computed order, and OVR-0001 holds R-1890 at final rank 1, so D-14 shows second until it is overridden itself. Tests that check the rain story read the computed rank.
65. **Must-include rule (F5).** A job an override moved up into the top 20 final ranks is forced into the package, in final-rank order, while it still fits the budget and crew time; a forced job may take its zone past the cap. The Planner labels it "Included by override OVR-xxxx".
66. **Who may override.** The request carries the acting role; the server returns 403 unless it is engineer or commissioner, and 422 for a reason under 15 characters, an approver outside Commissioner / Executive Engineer / Ward Engineer, or a rank outside 1 to queue length. The role is a demo switch, not authentication.
67. **Commissioner home (`/today`).** One screen answers what needs a decision: the latest work package with a "Sign off for council" button, rank overrides recorded since the last review, the five most urgent jobs in plain words, and one line each on rain and silent wards. Choosing the Commissioner role opens it. The other screens are unchanged and one click away. "Reviewed" is remembered per browser (the last OVR id seen), not stored on the server.
68. **Sign-off is an in-app record, not a signature.** `POST /api/packages/{id}/signoff` is commissioner-only and allowed once per package (403 / 409 otherwise). It is stored with the package's demo data and printed as one line under the blank wet-signature block in the PDF.
69. **Policy & ledger is three tabs** (Weights, Version history, Override ledger) selected by `?tab=`, so each part has the full width and the header menu can link to it.
70. **Less on screen by default.**
    - Type moves up one step (15 px base, 14 px small text).
    - The rain strip is a light band instead of a dark bar, and the key figures are one line.
    - Queue and package rows drop the contribution bar; the asset panel keeps it.
    - The asset panel puts the job, the estimate and an "Override rank" button at the top. The score working, citizen reports, the asset record and the override form start folded.
    - Header menus are trimmed to the main entry points, and the footer is one line.
    - Nothing was removed: every number and test-checked label is still in the page, one click away.

71. **Declutter pass: same features, less noise.**
    - Navigation is plain links. The council PDF export lives only on the Work package page.
    - Queue rows show at most two tags (Overridden, then rain) and a one-line reason. The reason leaves out the rain total (the rain tag carries it) and shortens facilities to "near a hospital".
    - Briefing filters are one row: a type select and an "Escalated by rain" toggle. The rain strip is one line, and its honesty note sits behind an info icon.
    - The map drops the grey zone dividers and flood outlines, and the legend is two short rows that fold on small screens. Overlapping package pins are spread apart.
    - Map geometry is simplified to about 5 m and rounded to 5 decimals; assets are still sent as one request so citywide recolouring keeps working. See docs/CLEANUP.md.

72. **Layout follows the Stitch design (docs/stitch/).**
    - Every staff page uses the same structure: a title row with its main action, three summary figures, then a list on the left and a sticky column on the right.
    - The palette moves to the Stitch tokens: civic teal (#0F5E63) for primary buttons, active tabs and links, with slightly adjusted risk colours. IBM Plex Sans, hairline borders and no shadows stay.
    - The Stitch screens have no map. InfraPath keeps its map in the right-hand column: on the Briefing it shrinks when a job is selected, and the inspection panel opens beneath it.
    - Lists show 4 jobs by default, with "Show more jobs" (Briefing, up to 20) and "Show all N jobs" (Work package).
    - The Stitch placeholder figures (₹ crore budgets, 60 wards, vouchers) were not copied; every number comes from the engine.

73. **Redesign: a calm light frame with one raised sheet.**
    - The pages sit on one white sheet inside a light grey frame; the sidebar is part of the frame, not a dark slab. Sections are divided by rules, and only tables and lists are boxed.
    - The accent is Arabian Sea teal-blue (#125D78): cool, so it never competes with the warm risk scale. The type is Public Sans, the US government's civic typeface.
    - Each decision page opens with a "Start with" lead. Its facts are labelled (Queue rank, Cost, Zone) rather than strung together with dots. A dial shows the job's Priority index in its risk colour.
    - Motion only answers what the person does or marks one moment: the nav and role plates slide to the new choice, the page settles 4 px on route change, buttons give slightly on press, and the lead's dial draws once. All of it respects reduced-motion.
    - Asset intelligence uses the shared header, figures and tables. CONSTANT_CASE statuses are shown as sentence-case pills (Confirmed, Needs check, Manual check).
    - Screenshots: docs/screens/redesign/.

74. **Show the calculations working, live, with real figures.**
    - Five "how it works" views: the Priority index (Briefing, Today and any open job), the work package solver (Work package), report trust (Asset intelligence), silent wards (Equity), and the override ledger's hash chain (Policy & ledger).
    - Each view fetches fresh figures from the server and shows the round-trip time. It then works through the engine's arithmetic one line at a time, and ends by checking its own answer against the server's. The work package view runs the real solver with the settings on screen.
    - None of it is a canned animation. The replays were checked against the server on 60 queue jobs, 84 report trust scores and all 8 zones, with no mismatches. The first version missed the cascade bonus and the cap of 5 on PoF; the check caught that and it was fixed.
    - New endpoint: GET /api/overrides/verify/steps returns each entry's link and recomputed SHA-256. test_f7 covers it detecting a tampered entry; e2e/live.spec.ts runs all five views.

75. **Brought over the pages from feature/infrapath-ui-redesign, and added a loading screen.**
    - That branch shares no git history with this one, and it is built on the older backend (api/ and frontend2/, before F3 to F7), so a merge would have replaced this work. Instead, its 41 source files that do not exist here were copied in unchanged, along with 5 images. Shared files (App, Header, api, format, store and the existing pages) keep this branch's versions.
    - Routes: /welcome is the landing page, so / stays the Briefing. /login, /register, /authority-login, /forgot-password and /citizen/* are as on that branch. Decision center, Grievances, Emergency response and Inspection lab join the sidebar. Every staff page now needs an engineer or commissioner session; anyone signed out goes to /welcome, and a citizen goes to /citizen.
    - Sign-in is the branch's demo sign-in: accounts are kept in this browser's localStorage, there are seeded demo accounts, and the server has no authentication. The new pages (grievances, emergency, inspection, decision center, citizen portal) run on browser-side demo data, not on the scoring API.
    - Loading screen: shown once per browser session. It checks the server, loads the asset register, reads the forecast and ranks the queue, timing each step, and leaves the answers in the query cache.
    - Tests: e2e/session.ts starts test browsers signed in and past the loading screen; e2e/app.spec.ts covers the loading screen, signing in and out, the role guard and each new page.

76. **The pages from the redesign branch now run on the server, in this design.**
    - Sign-in is server-side (backend/app/auth.py). Passwords are stored only as salted PBKDF2-SHA256 hashes (120,000 rounds). A session is a random bearer token held in a sessions table, so signing out ends it. The browser keeps the token and the public profile, never a password. Demo accounts (citizen, engineer, commissioner; password "password123") are seeded at start-up. Every API call sends the token, and a 401 signs the browser out. The existing read endpoints stay open. Every new write needs a staff session, and citizen endpoints need a citizen session.
    - There is no second copy of the city (backend/app/ops.py). A grievance is an engine case. A Decision center job is a queue item, with its rank, reason and factor shares. An emergency is either an asset the forecast escalated that is already High risk or worse, or an incident staff register. What people do is appended to a workflow_events table, which is append-only like the override ledger, and the current state is read back from those events.
    - Grievance SLA: a department meets it when a named officer is on the grievance within its hours (Roads 48, Drainage 36, Water 24, Streetlights 36, Public Safety 12). Resolving needs an after-repair photo. It closes the engine's case, so that evidence leaves the ranking, and reopening restores it.
    - Seeded cases arrive with no handling, which made 368 of 380 look ignored. On reset they now get a repeatable history: most reviewed and assigned in time, some late, a few untouched, and some in progress. Every seeded event is marked and labelled "demo history" on screen, and it never changes the ranking.
    - Inspections run the same severity model as citizen reports, plus a photo-quality check: edge variance for blur, mean brightness for exposure, and size.
    - Emergency response score = 35% danger to life + 25% importance + 15% access + 25% people affected (log scale); forecast items use 70% Priority index + 30% forecast rain. 75 or more is Critical, 50 or more High; respond-by is 2, 6 or 12 hours. The recommended team is the nearest free team with the right skill. Lifecycle steps go one at a time, and only the commissioner verifies closure.
    - Restyled the landing, sign-in pages and citizen portal into this design (tokens, Public Sans, the same pills and tables). The landing page shows the live map, the job ranked first and real totals instead of marketing copy, and the sign-in panel shows the live top of the queue. The ten browser-side mock stores, the mock "AI" files, the landing showcase sections and four unused images are deleted.
    - Tests: backend/tests/test_ops.py (12 tests: hashing, portals, sessions, the grievance workflow and its guards, append-only events, analytics totals, citizen reports bound to the account, tasks, inspections and the emergency lifecycle). e2e/ops.spec.ts works each page through the real server. e2e/session.ts now signs in through /api/auth/login.

77. **The citizen side speaks English, Kannada and Hindi; staff pages stay in English.**
    - Scope: the citizen portal (/citizen/*), citizen sign-in, registration and password reset, the public quick report and the case tracker. Staff work in the shared English vocabulary of the ranking, the ledger and the PDFs, so their pages do not change. A citizen's choice in the same browser never reaches them. Shared components take citizen=false (useT, AuthSplitShell) and stay English.
    - The choice is saved in this browser (localStorage "infrapath.lang"). It is offered in the header of every citizen page and on the profile page, and it sets the document's lang attribute while a citizen page is open. The Noto Sans Kannada and Devanagari fonts are fetched only when someone picks that language.
    - The server keeps speaking English. In the browser:
      - Fixed vocabularies are mapped: statuses (in plain words: Received, Being checked, Officer named, Repair under way, Fixed), categories, departments, priorities, risk levels, asset types, factors and trust parts.
      - Workflow actions ("Status changed to…", "Assigned to…", after-repair photo, inspection, staff log) are recognised by pattern and rebuilt.
      - Case titles are rebuilt from category and place.
      - Known sign-in errors are translated.
      - The engine's reason sentence is shown as written in English. Other languages get a sentence built from the same two largest factor shares, so the numbers match the bar.
      - Notes written by people, place names and officers' names are shown as written.
    - The signed-in report is now four steps (what, where, photo and note, check), each sliding in the direction you move. A review step lets you change any answer, and the success screen says what happens next. On phones the portal's tabs move to a bottom bar.
    - Tests: e2e/citizen.spec.ts switches to Kannada through the picker, checks that it survives a reload, reports a problem through every step in Kannada, switches to Hindi from the profile, and checks Hindi sign-in errors and the public report and tracker. It also checks that staff sign-in and staff pages stay English when a citizen language is set. Screenshots are in docs/screens/citizen.

78. **The landing page shows the workflow on one real case, not as a list of feature names.**
    - The "Follow one real case from report to repair" section takes the case the queue ranks first right now and walks it through six steps.
      - A resident reports it: the first report, its severity and how much it counts.
      - Reports become one case: the matched asset, the merged reports and the evidence strength.
      - The risk is scored: the Priority index, likelihood and consequence, the five factor shares, and the engine's reason.
      - It takes its place in the queue: the live top five, the rain escalation and any recorded override.
      - An officer is named: the department, who checked it, the officer, and the time taken against the department's target.
      - The repair is done and shown: work started, the after-repair photo, closure and the citizen update.
    - Every name, figure and time comes from /api/queue and /api/ops/grievances/{id}; nothing is illustrative. A step the case has not reached is labelled "Not reached yet", and its items say "Not yet", instead of being faked.
    - The steps play on their own every 7 seconds while the section is on screen. Picking a step or pressing Pause stops them, and autoplay is off when the visitor asks for reduced motion. The last step links to the case's public tracker.
    - The landing page keeps the redesign branch's highway hero photo (with its overlay and parallax) and the INFRAPath logo, as the user asked.
    - Tests: e2e/landing.spec.ts checks that the walkthrough follows the queue's first case, plays on its own, shows that case's figures on each step and opens its tracker.
79. **A grievance closes only on proof of work that someone else has checked.**
    - The officer can no longer mark a grievance Resolved. Once work is In Progress, the grievance page shows a "Proof of work" form instead.
      - It takes up to six files: photos (JPEG, PNG or WebP) and PDF documents such as a measurement sheet, at most 8 MB each.
      - It needs at least one photo and a note of what was done.
    - The server checks each photo and records the result with the proof. Each check passes, warns or fails.
      - Clear enough: sharpness, light and size.
      - New picture: not the complaint photo and not a photo from an earlier proof, using a perceptual hash.
      - When taken: the camera time, if there is one, must fall after the officer was assigned.
      - Where taken: the camera location, if there is one, must be within reach of the asset.
    - The checks inform the reviewer; they do not decide. Phones often strip time and place, so a missing value is a warning, not a failure.
    - A new staff page, Work verification (/verification, under Respond, with a count of proofs waiting), lists proofs as Waiting, Verified and Sent back.
      - The reviewer sees the complaint photo and the proof photo side by side with a drag-to-compare slider, each file with its checks, and the officer's note.
      - Approve and close grievance: records "Proof … verified" and moves the grievance to Resolved, with the approver as actor. The citizen update and the after-repair photo come from this decision.
      - Send back: needs a reason. The grievance stays In Progress, and the officer sees the reason above the form for new proof.
    - Separation of duties: the person who sent a proof gets 403 if they try to decide it, and the page says someone else must verify it.
    - Everything is an event in the append-only workflow log, so earlier proofs and their decisions stay visible on the grievance.
    - Files are stored as PF-<case>-<n>-<i>.<ext> and served by the existing photo endpoint with the right content type.
    - Endpoints:
      - POST /api/ops/grievances/{id}/proof
      - POST /api/ops/proofs/{id}/decision
      - GET /api/ops/proofs?state=
      - GET /api/ops/proofs/{id}
    - The old after-photo endpoint is gone.
    - Tests:
      - backend/tests/test_proofs.py covers the checks, separation of duties and a resubmitted photo being flagged.
      - e2e/ops.spec.ts: an engineer sends proof, cannot approve it, and the commissioner approves it from Work verification.
80. **Anyone who complained can look up its status by the number on their receipt, in English, Kannada or Hindi.**
    - The public page /status/{number} needs no sign-in.
      - It accepts a report number (RP-…) or a case number (C-…), in any case.
      - A badly formed number is caught before the server is asked; an unknown one says so.
      - It is linked from the citizen sign-in page, the quick-report receipt, the citizen header and each report in My reports.
    - It shows six plain stages: Received, Being checked, Officer named, Work under way, Work being verified and Fixed.
      - "Work being verified" is In Progress with proof waiting, so residents can see the department claims it is done before it is closed.
    - It also shows:
      - the department;
      - the officer;
      - how long naming an officer took against the department's target;
      - how many people reported it;
      - a history in plain words;
      - a small map.
    - Once proof is verified, it shows the photos of the finished work, labelled as checked by someone other than the officer. Unverified proof is mentioned but never shown.
    - It never shows who complained or anything about the other reporters. Staff notes are left out, except the reason when a complaint is closed without repair or proof is sent back.
    - The last four numbers looked up are kept on the device as one-tap chips.
    - The server is GET /api/ops/status/{ref} (backend/app/complaint_status.py). The page refreshes every minute.
    - Tests:
      - backend/tests/test_proofs.py checks lookup by both numbers, 404 and 422.
      - e2e/citizen.spec.ts checks the sign-in link, both errors, a real case and the Kannada page.
      - e2e/ops.spec.ts checks that a verified case shows Fixed with its photo.
81. **The landing page follows the redesign branch's design.**
    - The page now uses the design from feature/infrapath-ui-redesign, as the user asked:
      - the INFRAPath logo bar with section links and an "Open Authority Portal" button;
      - the highway hero;
      - the "Better Infrastructure Decisions. Stronger Communities." explorer with clickable asset markers;
      - the capability workbench (inspection, geospatial, risk forecast, explainable score) and its budget simulator;
      - the "Unified Accountability" citizen and authority cards;
      - the dark footer.
    - The sections come from that branch's StewardshipSection.tsx and CapabilityShowcase.tsx. road-damage.jpg is copied from it, and the hero image and logo are unchanged.
    - The live walkthrough of one real case (decision 78) stays, as "How It Works", between the workbench and the accountability cards.
    - Kept from this branch:
      - signed-in visitors go to their own portal;
      - the citizen card links to complaint status (decision 80);
      - the authority card mentions verifying proof of work (decision 79).
    - Tests: e2e/landing.spec.ts checks the hero, the capability tabs, the budget slider and the complaint-status link, as well as the walkthrough.
82. **Work verification opens with four seeded cases.**
    - So the page is not empty on first load, the demo data gives proof of work to four seeded grievances that are In Progress with an officer named (road jobs first, because the demo photos show a road patch). backend/app/demo.py seed_proofs() does this after seed_history(), at startup and on every demo reset, and only when no proof exists yet.
    - The four cases show the states a reviewer meets:
      - two proofs waiting, with every check passed;
      - one proof waiting where the second photo repeats the first, so the "new picture" check fails;
      - one case where the first proof was sent back by the commissioner's office ("One close photo is not enough"), and the second was verified, closing the case.
    - The photos are data/demo/after-patch-1..8.jpg, made by data/scripts/make_demo_photos.py from road-damage.jpg: a fresh asphalt patch laid over the pothole, each with a different crop and light. Each upload is stamped with a time after the officer was named and the case's location, and goes through the same checks as a real upload (proofs.store_proof_files).
    - Seeded proof events carry {"seeded": true} and a "seed-<case>" sender, so any staff member, including the commissioner, can decide them.
    - Closing the verified case would have ranked the city a third time during a reset (about 1.1 s). Engine.reset(seed) now runs the seeding between its own ranking and the ledger entry's, which ranks again anyway, so a reset still takes under 2 s.
    - Tests: backend/tests/test_proofs.py checks the counts, the failed check, the closed case, a commissioner approving a seeded proof and reseeding after a reset; e2e/ops.spec.ts expects the seeded proofs in the queue.
83. **Demo mode plays one complaint from report to verified repair.**
    - A "Demo mode" button on the landing page hero, in the staff sidebar and in the demo panel plays eight steps on its own:
      1. the resident reports a pothole with a photo and a pin;
      2. it becomes a ranked case;
      3. the engineer marks it Under Review;
      4. an officer of the Roads department is named;
      5. work starts;
      6. the officer sends two photos as proof;
      7. the commissioner's office verifies it;
      8. the public status page shows it Fixed with the photos.
    - Nothing is mocked. Each step signs in as the demo account that would really do it and calls the same endpoint as the page's own button, so the run leaves a real new case in the data. GET /api/demo/tour/spot picks a road with no case yet; GET /api/demo/photos/{name}?case= serves a proof photo stamped with the current time and that case's location.
    - A panel in the bottom-right corner says which step is on screen, who is acting and what just happened, and offers Pause, Next step and Stop. The part of the page that changed is scrolled into view and outlined for a moment. A failed step shows the error and "Try this step again".
    - Stopping or closing puts back the visitor's own session (or none) and the page they started from.
    - The runner (frontend/src/lib/demoTour.ts) lives outside React so it keeps going while pages change; components/DemoTour.tsx is the panel.
    - Tests: e2e/tour.spec.ts plays the whole run from the landing page, with screenshots in docs/screens/demo-mode, and checks pause and stop from a staff page.
