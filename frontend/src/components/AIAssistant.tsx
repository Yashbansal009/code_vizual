import { useState } from 'react';
import { Sparkles, Send, Wand2, Check, X, Lightbulb } from 'lucide-react';
import type { ResourceNode, Connection } from '@/types';
import type { ValidationIssue } from '@/types';

interface AIAssistantProps {
  onGenerate: (prompt: string) => void;
  pendingGraph: { nodes: ResourceNode[]; connections: Connection[] } | null;
  onAccept: () => void;
  onReject: () => void;
  issues: ValidationIssue[];
  onClose: () => void;
}

const EXAMPLES = [
  'Create a scalable web app with a load balancer and PostgreSQL database',
  'Serverless API with Lambda and RDS',
  'Static website with CloudFront CDN and S3 bucket',
  'Three-tier architecture: ALB, EC2 auto-scaling, and RDS multi-AZ',
  'Microservices with VPC, subnets, and RDS backend',
];

export function AIAssistant({ onGenerate, pendingGraph, onAccept, onReject, issues, onClose }: AIAssistantProps) {
  const [prompt, setPrompt] = useState('');

  const submit = () => {
    if (!prompt.trim()) return;
    onGenerate(prompt.trim());
    setPrompt('');
  };

  const recommendations = issues.filter((i) => i.severity === 'warning' || i.severity === 'error').slice(0, 5);

  return (
    <div className="bg-slate-900 border-l border-slate-800 flex flex-col h-full">
      <div className="px-4 py-3 border-b border-slate-800 flex items-center gap-2">
        <Wand2 className="w-4 h-4 text-sky-400" />
        <h2 className="text-sm font-semibold text-slate-200 flex-1">AI Assistant</h2>
        <button onClick={onClose} className="w-5 h-5 rounded-md text-slate-500 hover:text-slate-300 flex items-center justify-center transition-colors" title="Close AI Assistant">
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* Recommendations */}
        {recommendations.length > 0 && !pendingGraph && (
          <div>
            <div className="flex items-center gap-1.5 mb-2">
              <Lightbulb className="w-3.5 h-3.5 text-amber-400" />
              <h3 className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">AI Recommendations</h3>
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
        {pendingGraph ? (
          <div className="space-y-3">
            <div className="flex items-center gap-2 px-3 py-2.5 rounded-lg bg-sky-500/10 border border-sky-500/20 text-xs text-sky-300">
              <Sparkles className="w-3.5 h-3.5 flex-shrink-0" />
              AI generated {pendingGraph.nodes.length} resources and {pendingGraph.connections.length} connections
            </div>
            <div className="space-y-1">
              {pendingGraph.nodes.map((n) => (
                <div key={n.id} className="flex items-center gap-2 px-2.5 py-1.5 rounded-md bg-slate-800/50 text-[11px] text-slate-400">
                  <span className="w-1.5 h-1.5 rounded-full bg-sky-400" />
                  {n.name}
                </div>
              ))}
            </div>
            <div className="flex gap-2">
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
        ) : (
          <>
            <p className="text-xs text-slate-400 leading-relaxed">
              Describe your architecture in plain English. The AI will convert it into a visual diagram you can accept or reject.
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

      <div className="p-3 border-t border-slate-800">
        <div className="relative">
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit();
            }}
            placeholder="Describe your architecture..."
            rows={3}
            className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2.5 pr-10 text-sm text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-500 transition-colors resize-none"
          />
          <button
            onClick={submit}
            disabled={!prompt.trim()}
            className="absolute bottom-2.5 right-2.5 w-7 h-7 rounded-md bg-sky-500 hover:bg-sky-400 disabled:bg-slate-700 disabled:text-slate-600 text-white flex items-center justify-center transition-colors"
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </div>
        <p className="text-[10px] text-slate-600 mt-2 flex items-center gap-1">
          <Sparkles className="w-3 h-3" /> Press Cmd+Enter to generate
        </p>
      </div>
    </div>
  );
}
