import { useState } from 'react';
import { Sparkles, Send, Wand2, Check, X, Lightbulb, RefreshCw, AlertTriangle, Cpu, Loader2 } from 'lucide-react';
import type { ResourceNode, Connection } from '@/types';
import type { ValidationIssue } from '@/types';

export interface AIStatus {
  available: boolean;
  model?: string;
  models_found?: string[];
  message?: string;
}

interface AIAssistantProps {
  onGenerate: (prompt: string) => Promise<boolean>;
  pendingGraph: { nodes: ResourceNode[]; connections: Connection[] } | null;
  onAccept: () => void;
  onReject: () => void;
  issues: ValidationIssue[];
  onClose: () => void;
  isGenerating?: boolean;
  aiExplanation?: string | null;
  aiWarnings?: string[];
  aiStatus?: AIStatus | null;
  onRefreshAIStatus?: () => void;
}

const EXAMPLES = [
  'Create a scalable web app with a load balancer and PostgreSQL database',
  'Serverless API with Lambda and RDS',
  'Static website with CloudFront CDN and S3 bucket',
  'Three-tier architecture: ALB, EC2 auto-scaling, and RDS multi-AZ',
  'Microservices with VPC, subnets, and RDS backend',
];

export function AIAssistant({
  onGenerate,
  pendingGraph,
  onAccept,
  onReject,
  issues,
  onClose,
  isGenerating = false,
  aiExplanation = null,
  aiWarnings = [],
  aiStatus = null,
  onRefreshAIStatus,
}: AIAssistantProps) {
  const [prompt, setPrompt] = useState('');

  const submit = async () => {
    if (!prompt.trim() || isGenerating) return;
    if (await onGenerate(prompt.trim())) setPrompt('');
  };

  const recommendations = issues.filter((i) => i.severity === 'warning' || i.severity === 'error').slice(0, 5);

  return (
    <div className="bg-slate-900 border-l border-slate-800 flex flex-col h-full">
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-800 flex items-center gap-2">
        <Wand2 className="w-4 h-4 text-sky-400" />
        <h2 className="text-sm font-semibold text-slate-200 flex-1">Architecture Generator</h2>
        {onRefreshAIStatus && (
          <button
            onClick={onRefreshAIStatus}
            className="w-5 h-5 rounded-md text-slate-500 hover:text-slate-300 flex items-center justify-center transition-colors"
            title="Refresh Ollama status"
          >
            <RefreshCw className="w-3 h-3" />
          </button>
        )}
        <button
          onClick={onClose}
          className="w-5 h-5 rounded-md text-slate-500 hover:text-slate-300 flex items-center justify-center transition-colors"
          title="Close Architecture Generator"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Ollama Engine Status Banner */}
      <div className="px-3 py-1.5 bg-slate-950/60 border-b border-slate-800/80 flex items-center justify-between text-[11px]">
        <div className="flex items-center gap-1.5 overflow-hidden">
          <Cpu className={`w-3 h-3 flex-shrink-0 ${aiStatus?.available ? 'text-emerald-400' : 'text-amber-400'}`} />
          <span className="text-slate-400 font-medium truncate">
            {aiStatus?.available ? (
              <span className="text-emerald-300">
                Ollama: <strong className="font-semibold text-emerald-200">{aiStatus.model || 'Connected'}</strong>
              </span>
            ) : (
              <span className="text-amber-300/90" title={aiStatus?.message || 'Ollama offline'}>
                Ollama Offline (Local Fallback)
              </span>
            )}
          </span>
        </div>
        <span
          className={`w-2 h-2 rounded-full flex-shrink-0 ${
            aiStatus?.available ? 'bg-emerald-500 shadow-sm shadow-emerald-500/50' : 'bg-amber-500'
          }`}
          title={aiStatus?.available ? 'Ollama running and ready' : 'Ollama not detected on port 11434'}
        />
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* Generating spinner */}
        {isGenerating && (
          <div className="flex flex-col items-center justify-center p-6 rounded-xl bg-sky-500/5 border border-sky-500/20 text-center space-y-3">
            <Loader2 className="w-6 h-6 text-sky-400 animate-spin" />
            <div className="space-y-1">
              <p className="text-xs font-medium text-sky-200">
                {aiStatus?.available ? 'Generating your architecture...' : 'Generating architecture from your description...'}
              </p>
              <p className="text-[11px] text-slate-400">Synthesizing nodes, connections, and placement rules</p>
            </div>
          </div>
        )}

        {/* Recommendations */}
        {!isGenerating && recommendations.length > 0 && !pendingGraph && (
          <div>
            <div className="flex items-center gap-1.5 mb-2">
              <Lightbulb className="w-3.5 h-3.5 text-amber-400" />
              <h3 className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">Architecture Recommendations</h3>
            </div>
            <div className="space-y-1.5">
              {recommendations.map((r, i) => (
                <div key={r.id} className="flex items-start gap-2 px-2.5 py-2 rounded-lg bg-amber-500/5 border border-amber-500/20 text-xs text-amber-200/80 leading-relaxed">
                  <span className="text-amber-500 font-mono flex-shrink-0">{i + 1}.</span>
                  <span>{r.message}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Pending generated graph */}
        {!isGenerating && pendingGraph && (
          <div className="space-y-3">
            <div className="flex items-center gap-2 px-3 py-2.5 rounded-lg bg-sky-500/10 border border-sky-500/20 text-xs text-sky-300">
              <Sparkles className="w-3.5 h-3.5 flex-shrink-0" />
              <span>
                Generated <strong>{pendingGraph.nodes.length}</strong> resources and <strong>{pendingGraph.connections.length}</strong> connections
              </span>
            </div>

            {/* AI Explanation */}
            {aiExplanation && (
              <div className="px-3 py-2 rounded-lg bg-slate-800/80 border border-slate-700/60 text-xs text-slate-300 leading-relaxed space-y-1">
                <span className="text-[10px] uppercase tracking-wider text-sky-400 font-semibold block">Design Overview</span>
                <p>{aiExplanation}</p>
              </div>
            )}

            {/* AI Warnings */}
            {aiWarnings && aiWarnings.length > 0 && (
              <div className="px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/20 text-xs text-amber-300 leading-relaxed space-y-1">
                <div className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-amber-400 font-semibold">
                  <AlertTriangle className="w-3 h-3" />
                  <span>Validation Warnings</span>
                </div>
                <ul className="list-disc list-inside space-y-0.5 text-[11px] text-amber-200/90">
                  {aiWarnings.map((w, idx) => (
                    <li key={idx}>{w}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* Nodes preview list */}
            <div className="space-y-1 max-h-48 overflow-y-auto pr-1">
              {pendingGraph.nodes.map((n) => (
                <div key={n.id} className="flex items-center justify-between px-2.5 py-1.5 rounded-md bg-slate-800/50 text-[11px] text-slate-300">
                  <div className="flex items-center gap-2 truncate">
                    <span className="w-1.5 h-1.5 rounded-full bg-sky-400 flex-shrink-0" />
                    <span className="truncate">{n.name}</span>
                  </div>
                  <span className="text-[10px] text-slate-500 uppercase font-mono">{n.kind}</span>
                </div>
              ))}
            </div>

            <div className="flex gap-2 pt-1">
              <button
                onClick={onAccept}
                className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-medium hover:bg-emerald-500/25 transition-colors"
              >
                <Check className="w-3.5 h-3.5" />
                Accept
              </button>
              <button
                onClick={onReject}
                className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 text-xs font-medium hover:bg-red-500/20 transition-colors"
              >
                <X className="w-3.5 h-3.5" />
                Reject
              </button>
            </div>
          </div>
        )}

        {!isGenerating && !pendingGraph && (
          <>
            <p className="text-xs text-slate-400 leading-relaxed">
              Describe your architecture in plain English. It will be turned into a visual topology that you can inspect, accept, or reject.
            </p>
            <div className="space-y-1.5">
              <p className="text-[10px] font-semibold text-slate-600 uppercase tracking-wider">Try these</p>
              {EXAMPLES.map((ex) => (
                <button
                  key={ex}
                  onClick={() => setPrompt(ex)}
                  className="w-full text-left px-2.5 py-2 rounded-lg bg-slate-800/50 border border-slate-800 text-xs text-slate-400 hover:border-sky-500/40 hover:text-sky-300 transition-all"
                >
                  {ex}
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Input Footer */}
      <div className="p-3 border-t border-slate-800">
        <div className="relative">
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            disabled={isGenerating}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit();
            }}
            placeholder={isGenerating ? 'Generating architecture...' : 'Describe your architecture...'}
            rows={3}
            className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2.5 pr-10 text-sm text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-500 disabled:opacity-60 transition-colors resize-none"
          />
          <button
            onClick={submit}
            disabled={!prompt.trim() || isGenerating}
            className="absolute bottom-2.5 right-2.5 w-7 h-7 rounded-md bg-sky-500 hover:bg-sky-400 disabled:bg-slate-700 disabled:text-slate-600 text-white flex items-center justify-center transition-colors"
          >
            {isGenerating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
          </button>
        </div>
        <p className="text-[10px] text-slate-600 mt-2 flex items-center gap-1">
          <Sparkles className="w-3 h-3" /> Press Ctrl+Enter or Cmd+Enter to generate
        </p>
      </div>
    </div>
  );
}
