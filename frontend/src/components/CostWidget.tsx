import { DollarSign, TrendingUp } from 'lucide-react';
import type { CostLine } from '@/types';

interface CostWidgetProps {
  costLines: CostLine[];
  total: number;
  pricingRegion: string;
  expanded: boolean;
  onToggle: () => void;
}

export function CostWidget({ costLines, total, pricingRegion, expanded, onToggle }: CostWidgetProps) {
  if (costLines.length === 0) return null;

  const top3 = costLines.slice(0, 5);

  return (
    <div
      className="absolute top-4 left-4 z-20 w-56 rounded-xl bg-slate-900/95 backdrop-blur-sm border border-slate-800 shadow-xl overflow-hidden"
      title={`Estimated AWS On-Demand cost for ${pricingRegion}; prices checked 2026-11-12. Assumes 730 hours/month and excludes taxes, data transfer, and discounts.`}
    >
      <button
        onClick={onToggle}
        className="w-full flex items-center gap-2.5 px-3 py-2.5 hover:bg-slate-800/50 transition-colors"
      >
        <div className="w-7 h-7 rounded-lg bg-emerald-500/15 text-emerald-400 flex items-center justify-center flex-shrink-0">
          <DollarSign className="w-4 h-4" />
        </div>
        <div className="flex-1 text-left">
          <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider leading-tight">Est. Monthly Cost</p>
          <p className="text-base font-bold text-emerald-300 font-mono leading-tight">${total}/mo</p>
        </div>
        <TrendingUp className="w-3.5 h-3.5 text-slate-600 flex-shrink-0" />
      </button>

      {expanded && (
        <div className="border-t border-slate-800 divide-y divide-slate-800/70">
          {top3.map((line) => (
            <div key={line.resourceId} className="flex items-center justify-between px-3 py-1.5">
              <span className="text-[11px] text-slate-400 truncate pr-2">{line.name}</span>
              <span className="text-[11px] text-slate-300 font-mono flex-shrink-0">${line.monthlyCost}</span>
            </div>
          ))}
          {costLines.length > top3.length && (
            <div className="px-3 py-1.5 text-[10px] text-slate-600 text-center">
              +{costLines.length - top3.length} more resources
            </div>
          )}
        </div>
      )}
    </div>
  );
}
