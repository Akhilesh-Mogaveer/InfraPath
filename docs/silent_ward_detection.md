# Silent Ward Detection (`services/silent_ward_detector.py`)

## Purpose

Identifies wards where structural infrastructure risk is high while citizen complaint activity is disproportionately low, helping authorities surface potential under-reporting gaps rather than allocating maintenance solely by loudest complaint volume.

## Metrics Computed per Ward

1. `total_assets`
2. `average_risk_score` (mean structural F3 risk across ward assets)
3. `high_risk_asset_count` (assets with risk score $\ge 25.0$ or condition $< 30$)
4. `total_complaint_count`
5. `complaints_per_asset` and `complaints_per_100_assets`
6. `normalized_complaint_rate` (normalizes complaint activity by asset count and available population/exposure metadata)
7. `risk_percentile` ($0\text{--}100$, mid-rank ties)
8. `complaint_percentile` ($0\text{--}100$, mid-rank ties)

## Silent Ward Gap & Classification

$$\text{SilentWardGap} = \text{RiskPercentile} - \text{ComplaintPercentile}$$

| Classification | Condition (configurable) | Meaning |
|---|---|---|
| `INSUFFICIENT_DATA` | `total_assets < 5` or missing risk scores | Too few assets for percentile comparison |
| `POTENTIAL_SILENT_WARD` | `SilentWardGap >= 25.0` | High risk, disproportionately low complaints — potential under-reporting signal requiring field verification |
| `MONITOR` | `10.0 <= SilentWardGap < 25.0` | Moderate positive gap — monitor trends during routine inspections |
| `NORMAL` | `SilentWardGap < 10.0` | Complaint activity keeps pace with or exceeds structural risk |

> **Important**: The detector never automatically declares a ward "neglected"; all flags are explicitly framed as potential under-reporting signals requiring field verification.
