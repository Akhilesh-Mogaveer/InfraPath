# InfraPath Municipal Data Sources & Governance

InfraPath maintains a **strict separation** between the core **Mangaluru** maintenance prioritization queue (`data/seed/*`, `data/infrapath.db`, `backend/app/engine/*`) and external/municipal **Municipal Data Intelligence** datasets (`data/data_web/municipal_sources.csv`, `data/raw/municipal/`, `data/processed/municipal/`).

## Three-Group Source Classification

Sources are organized into three distinct categories so third-party archives and official reference taxonomies are never misrepresented as live municipal grievance feeds:

1. **Official Municipal Connections (`official_connection`)**
   - `BBMP_OFFICIAL_PORTAL` (`https://site.bbmp.gov.in/`): Temporarily unavailable during Stage 1 inspection (`HTTP 502` connection reset / `bbmp.gov.in` expired TLS).
   - `BBMP_SAHAAYA2_PORTAL` (`https://nammabengaluru.org.in/`, `https://sahaaya2.bbmp.gov.in/`): Official portal — authentication required (staff login + CAPTCHA on `sahaaya2.bbmp.gov.in`; citizen mobile OTP / `user_guid` / individual Complaint ID on Namma Bengaluru).
   - `BENSCL_COMPLAINT_LOOKUP` (`https://smartoneblr.com/NicApplicationStatus.htm`): Official — individual complaint lookup only (Complaint ID + Mobile Number); automated bulk collection prohibited.
   - `BENSCL_OPEN_DATA` (`https://opendata.benscl.com/`): Official open-data portal (DKAN); search queries timed out during inspection and no BBMP bulk grievance dataset was identified.
   - `MANGALURU_SMARTCITY_STATUS`: Preserved Mangaluru citizen lookup entry; blocked from automated bulk scraping.

2. **Official Reference Data (`official_reference`)**
   - `BBMP_REF_DEPARTMENTS` (`https://nammabengaluru.org.in/api/v1/departments/list`): Public official read-only JSON endpoint returning civic department codes (`BBMP`, `BESCOM`, `BMRCL`, etc.).
   - `BBMP_REF_GRIEVANCE_CATEGORIES` (`https://sahaaya2.bbmp.gov.in/webapi/api/grievance/GrievanceCategories?department=BBMP`): Public official read-only JSON endpoint returning BBMP `Cat_ID` and bilingual `Category_Name` taxonomy.
   - Persisted separately under `data/processed/municipal/<city>/reference_data.json` and **never** represented or ingested as citizen complaint records.

3. **External / Historical Datasets (`external_dataset`)**
   - `BBMP_GRIEVANCES_2025`, `BBMP_GRIEVANCES_2024`, `BBMP_GRIEVANCES_2023`: OpenCity third-party CSV archives (`BBMP_GRIEVANCES_2025` failed HTTP check with 403 Cloudflare).
   - `BBMP_SAHAAYA_GRIEVANCES`: Community GitHub compressed CSV export (ODbL; 200-record PII-sanitized sample preserved; attribution and share-alike obligations apply).
   - `ICHANGEMYCITY_WARD_AGGREGATES`: Janaagraha / I Change My City ward-level complaint counts till 2023 (`External / Aggregate`).

## Authorized Municipal Export Extension Point

Speculative PDF/Excel scraping is disabled. `backend/app/ingestion/collectors.py` exposes `AuthorizedExportAdapter`, `register_authorized_export_adapter()`, and `collect_authorized_export()` for future verified official CSV/XLSX/PDF feeds once BBMP IT (`dcio-it@bbmp.gov.in`, `pgm-it@bbmp.gov.in`) grants bulk export authorization.
