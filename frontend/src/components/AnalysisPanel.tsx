import type { ValidationIssue, SecurityFinding, CostLine } from '@/types';
import { AlertTriangle, AlertCircle, Info, ShieldAlert, CheckCircle2, DollarSign, X } from 'lucide-react';

interface AnalysisPanelProps {
  issues: ValidationIssue[];
  findings: SecurityFinding[];
  costLines: CostLine[];
  totalCost: number;
  onJumpTo: (nodeId: string) => void;
  onClose: () => void;
}

const SEVERITY_ICON = {
  error: AlertCircle,
  warning: AlertTriangle,
  info: Info,
};

const SEVERITY_COLOR = {
  error: 'text-red-400 bg-red-500/10 border-red-500/30',
  warning: 'text-amber-400 bg-amber-500/10 border-amber-500/30',
  info: 'text-sky-400 bg-sky-500/10 border-sky-500/30',
};

const FINDING_COLOR = {
  critical: 'text-red-400 bg-red-500/10 border-red-500/30',
  high: 'text-orange-400 bg-orange-500/10 border-orange-500/30',
  medium: 'text-amber-400 bg-amber-500/10 border-amber-500/30',
  low: 'text-sky-400 bg-sky-500/10 border-sky-500/30',
};

export function AnalysisPanel({
  issues,
  findings,
  costLines,
  totalCost,
  onJumpTo,
  onClose,
}: AnalysisPanelProps) {
  const errors = issues.filter((i) => i.severity === 'error').length;
  const warnings = issues.filter((i) => i.severity === 'warning').length;

  return (
    <div className="w-96 bg-slate-900 border-l border-slate-800 flex flex-col flex-shrink-0">
      <div className="px-4 py-3 border-b border-slate-800 flex items-center gap-2">
        <h2 className="text-xs font-semibold text-slate-400 uppercase tracking-wider flex-1">Pre-Deployment Analysis</h2>
        <button onClick={onClose} className="w-5 h-5 rounded-md text-slate-500 hover:text-slate-300 flex items-center justify-center transition-colors" title="Close analysis">
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        {/* Validation */}
        <div>
          <div className="flex items-center gap-2 mb-3">
            <h3 className="text-sm font-semibold text-slate-200">Architecture Validation</h3>
            {errors === 0 && warnings === 0 ? (
              <span className="ml-auto text-xs text-emerald-400 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> Clean
              </span>
            ) : (
              <span className="ml-auto text-xs text-slate-500">
                {errors > 0 && <span className="text-red-400">{errors} errors</span>}
                {errors > 0 && warnings > 0 && ' · '}
                {warnings > 0 && <span className="text-amber-400">{warnings} warnings</span>}
              </span>
            )}
          </div>
          {issues.length === 0 ? (
            <div className="flex items-center gap-2 px-3 py-3 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-300">
              <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
              No architectural issues detected.
            </div>
          ) : (
            <div className="space-y-2">
              {issues.map((issue) => {
                const Icon = SEVERITY_ICON[issue.severity];
                return (
                  <button
                    key={issue.id}
                    onClick={() => issue.resourceId && onJumpTo(issue.resourceId)}
                    className={`w-full flex items-start gap-2.5 px-3 py-2.5 rounded-lg border text-left ${SEVERITY_COLOR[issue.severity]} ${issue.resourceId ? 'hover:brightness-125 cursor-pointer' : 'cursor-default'}`}
                  >
                    <Icon className="w-4 h-4 flex-shrink-0 mt-0.5" />
                    <span className="text-xs leading-relaxed">{issue.message}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Security */}
        <div>
          <div className="flex items-center gap-2 mb-3">
            <h3 className="text-sm font-semibold text-slate-200">Security Scan (Checkov)</h3>
            {findings.length === 0 ? (
              <span className="ml-auto text-xs text-emerald-400 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> Passed
              </span>
            ) : (
              <span className="ml-auto text-xs text-amber-400">{findings.length} findings</span>
            )}
          </div>
          {findings.length === 0 ? (
            <div className="flex items-center gap-2 px-3 py-3 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-300">
              <ShieldAlert className="w-4 h-4 flex-shrink-0" />
              No security vulnerabilities detected.
            </div>
          ) : (
            <div className="space-y-2">
              {findings.map((f) => (
                <div
                  key={f.id}
                  className={`px-3 py-2.5 rounded-lg border ${FINDING_COLOR[f.severity]}`}
                >
                  <div className="flex items-center gap-2 mb-0.5">
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800/80 text-slate-400">{f.rule}</span>
                    <span className="text-[10px] uppercase font-semibold opacity-80">{f.severity}</span>
                  </div>
                  <p className="text-xs leading-relaxed">{f.message}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Cost */}
        <div>
          <div className="flex items-center gap-2 mb-3">
            <h3 className="text-sm font-semibold text-slate-200">Cost Estimate</h3>
            <span className="ml-auto text-xs text-slate-500">Monthly</span>
          </div>
          <div className="rounded-lg bg-slate-800/50 border border-slate-800 overflow-hidden">
            <div className="divide-y divide-slate-800">
              {costLines.length === 0 ? (
                <div className="px-3 py-4 text-xs text-slate-600 text-center">No resources to estimate</div>
              ) : (
                costLines.map((line) => (
                  <div key={line.resourceId} className="flex items-center justify-between px-3 py-2">
                    <span className="text-xs text-slate-300 truncate pr-2">{line.name}</span>
                    <span className="text-xs text-slate-400 font-mono flex-shrink-0">${line.monthlyCost}/mo</span>
                  </div>
                ))
              )}
            </div>
            {costLines.length > 0 && (
              <div className="flex items-center justify-between px-3 py-2.5 bg-emerald-500/10 border-t border-emerald-500/20">
                <span className="text-xs font-semibold text-emerald-300 flex items-center gap-1.5">
                  <DollarSign className="w-3.5 h-3.5" /> Total
                </span>
                <span className="text-sm font-bold text-emerald-300 font-mono">${totalCost}/mo</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
