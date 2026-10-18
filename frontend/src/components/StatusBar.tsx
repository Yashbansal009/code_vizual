import { useEffect, useState, useRef } from 'react';
import { Check, AlertCircle, Loader2, Info } from 'lucide-react';

export interface StatusMessage {
  id: number;
  text: string;
  type: 'success' | 'error' | 'info' | 'loading';
}

interface StatusBarProps {
  message: StatusMessage | null;
  nodeCount: number;
  connectionCount: number;
  cost: number;
  provider: string;
  region: string;
  errorCount: number;
}

export function StatusBar({ message, nodeCount, connectionCount, cost, provider, region, errorCount }: StatusBarProps) {
  const [showMsg, setShowMsg] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (message) {
      setShowMsg(true);
      if (timerRef.current) clearTimeout(timerRef.current);
      if (message.type !== 'loading') {
        timerRef.current = setTimeout(() => setShowMsg(false), 3000);
      }
    }
  }, [message]);

  const icon = message?.type === 'success' ? <Check className="w-3 h-3 text-emerald-400" />
    : message?.type === 'error' ? <AlertCircle className="w-3 h-3 text-red-400" />
    : message?.type === 'loading' ? <Loader2 className="w-3 h-3 text-sky-400 animate-spin" />
    : <Info className="w-3 h-3 text-slate-500" />;

  return (
    <div className="h-7 bg-slate-900 border-t border-slate-800 flex items-center px-3 gap-4 text-[10px] text-slate-500 flex-shrink-0 overflow-hidden">
      <div className={`flex items-center gap-1.5 transition-opacity ${showMsg ? 'opacity-100' : 'opacity-50'}`}>
        {icon}
        <span className={message?.type === 'error' ? 'text-red-400' : message?.type === 'success' ? 'text-emerald-400' : 'text-slate-400'}>
          {message?.text ?? 'Ready'}
        </span>
      </div>
      <div className="flex items-center gap-3 ml-auto">
        <span className="flex items-center gap-1">
          <span className="text-slate-600">Resources:</span>
          <span className="text-slate-400 font-mono">{nodeCount}</span>
        </span>
        <span className="flex items-center gap-1">
          <span className="text-slate-600">Edges:</span>
          <span className="text-slate-400 font-mono">{connectionCount}</span>
        </span>
        {errorCount > 0 && (
          <span className="flex items-center gap-1 text-red-400">
            <AlertCircle className="w-3 h-3" />
            {errorCount} {errorCount === 1 ? 'error' : 'errors'}
          </span>
        )}
        <span className="flex items-center gap-1">
          <span className="text-slate-600">Est:</span>
          <span className="text-emerald-400 font-mono">${cost}/mo</span>
        </span>
        <span className="text-slate-600 uppercase">{provider} · {region}</span>
      </div>
    </div>
  );
}
