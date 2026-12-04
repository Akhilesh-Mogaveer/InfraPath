# F3 Risk Engine Integration (`integrations/f3_risk_engine.py`)

## Integration Contract

Member 1's `F3IntegrationAdapter` accepts Member 2's F3 Risk Engine outputs without recreating Member 2's risk scoring logic and **never overwrites original F3 risk scores**.

### Expected Input Fields (`POST /api/wards/equity-adjustment`)

```json
{
  "records": [
    {
      "asset_id": "D-810",
      "ward_id": "Z-KUD",
      "ward_name": "Kudroli",
      "asset_type": "drain",
      "infrastructure_condition": 18.0,
      "risk_score": 64.5,
      "complaint_count": 0,
      "population": 28000,
      "area_km2": 2.1,
      "exposure": 0.72
    }
  ],
  "equity_weight": 0.5,
  "equity_max_factor": 1.25,
  "silent_gap_threshold_pct": 25.0
}
```

When `records` is omitted or empty, the adapter reads live structural risk (`PoF * CoF`) and complaint counts directly from the InfraPath `Engine` snapshot.

### Output Returned to F3 / Priority Engine

Each ward receives:
- `ward_id`, `ward_name`
- `risk_percentile`, `complaint_percentile`, `silent_ward_gap`
- `classification` (`POTENTIAL_SILENT_WARD`, `MONITOR`, `NORMAL`, `INSUFFICIENT_DATA`)
- `inspection_recommendation`
- `equity_adjustment_factor`: $\min(\text{max\_factor},\ 1 + w_q \cdot \max(0, \text{gap}/100))$
- `original_average_risk_score` (preserved unmodified)
- `adjusted_risk_preview` (`original_average_risk_score * equity_adjustment_factor`)
- `explanation`
