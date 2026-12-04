import { AlertCircle, TrendingDown } from "lucide-react";
import type { InfraAsset } from "../../lib/infraTypes";
import { PriorityBadge } from "../grievance/GrievanceBadges";

export function RiskPredictionCard({ asset }: { asset: InfraAsset }) {
  const { risk } = asset;
  return (
    <section className="bg-card border border-rule rounded-md p-4">
      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-rule">
        <h3 className="text-sm font-semibold">Infrastructure Risk Prediction</h3>
        <PriorityBadge score={risk.score} tier={risk.level} />
      </div>

      <div className="grid grid-cols-3 gap-2 mt-3 text-xs">
        <div className="bg-paper p-2 rounded-sm border border-rule">
          <div className="text-2xs text-muted">Condition</div>
          <div className="num text-base font-semibold mt-0.5">{asset.conditionScore}/100</div>
        </div>
        <div className="bg-paper p-2 rounded-sm border border-rule">
          <div className="text-2xs text-muted">Daily Usage</div>
          <div className="num text-base font-semibold mt-0.5">{asset.trafficDaily.toLocaleString("en-IN")}</div>
        </div>
        <div className="bg-paper p-2 rounded-sm border border-rule">
          <div className="text-2xs text-muted">Observations</div>
          <div className="num text-base font-semibold mt-0.5">{asset.historicalObservations.length}</div>
        </div>
      </div>

      <div className="mt-3">
        <div className="text-xs font-medium text-ink-2 mb-1.5">Contributing Risk Factors</div>
        <ul className="flex flex-col gap-1 text-xs">
          {risk.contributingFactors.map((f) => (
            <li key={f.label} className="flex justify-between gap-2 py-1 border-b border-rule last:border-b-0">
              <span className="text-ink-2">{f.label}</span>
              <span className="num font-medium text-right">{f.impact}</span>
            </li>
          ))}
        </ul>
      </div>

      {risk.hasSufficientHistory ? (
        <div className="mt-3 bg-paper-2 border border-rule rounded-sm p-3">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-ink">
            <TrendingDown size={14} className="text-warn" />
            <span>Deterioration Forecast (Sufficient History)</span>
          </div>
          <p className="text-2xs text-ink-2 mt-1">{risk.historyNote}</p>
          <div className="grid grid-cols-3 gap-2 mt-2 text-xs">
            <div className="bg-card p-2 rounded-sm border border-rule text-center">
              <div className="text-2xs text-muted">+30 days</div>
              <div className="num font-semibold">{risk.projected30dCondition}/100</div>
            </div>
            <div className="bg-card p-2 rounded-sm border border-rule text-center">
              <div className="text-2xs text-muted">+60 days</div>
              <div className="num font-semibold">{risk.projected60dCondition}/100</div>
            </div>
            <div className="bg-card p-2 rounded-sm border border-rule text-center">
              <div className="text-2xs text-muted">+90 days</div>
              <div className="num font-semibold text-warn">
                {risk.projected90dCondition}/100 ({risk.projectedRiskLevel})
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="mt-3 bg-paper-2 border border-rule rounded-sm p-3 flex items-start gap-2 text-xs text-ink-2">
          <AlertCircle size={15} className="text-muted shrink-0 mt-0.5" />
          <div>
            <div className="font-medium text-ink">Current Risk Assessment Only</div>
            <p className="text-2xs mt-0.5">{risk.historyNote}</p>
          </div>
        </div>
      )}
    </section>
  );
}
