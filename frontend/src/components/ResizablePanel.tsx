import { useState, useCallback, useRef, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, GripVertical } from 'lucide-react';

interface ResizablePanelProps {
  side: 'left' | 'right';
  initialWidth: number;
  minWidth: number;
  maxWidth: number;
  collapsed: boolean;
  onToggleCollapse: () => void;
  children: ReactNode;
}

export function ResizablePanel({
  side,
  initialWidth,
  minWidth,
  maxWidth,
  collapsed,
  onToggleCollapse,
  children,
}: ResizablePanelProps) {
  const [width, setWidth] = useState(initialWidth);
  const [resizing, setResizing] = useState(false);
  const startXRef = useRef(0);
  const startWidthRef = useRef(0);

  const onMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    setResizing(true);
    startXRef.current = e.clientX;
    startWidthRef.current = width;

    const onMove = (ev: MouseEvent) => {
      const delta = side === 'left' ? ev.clientX - startXRef.current : startXRef.current - ev.clientX;
      const newWidth = Math.max(minWidth, Math.min(maxWidth, startWidthRef.current + delta));
      setWidth(newWidth);
    };
    const onUp = () => {
      setResizing(false);
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  }, [width, side, minWidth, maxWidth]);

  const panelLabel = side === 'left' ? 'Resources' : 'Properties';

  if (collapsed) {
    return (
      <div className={`flex-shrink-0 w-12 bg-slate-900 ${side === 'left' ? 'border-r' : 'border-l'} border-slate-800 flex flex-col items-center py-3 gap-4`}>
        <button
          onClick={onToggleCollapse}
          className="w-8 h-8 rounded-lg bg-slate-800 text-slate-400 hover:text-slate-200 flex items-center justify-center transition-colors"
          title={`Expand ${panelLabel}`}
          aria-label={`Expand ${panelLabel}`}
        >
          {side === 'left' ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>
        <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-widest [writing-mode:vertical-rl] rotate-180">
          {panelLabel}
        </span>
      </div>
    );
  }

  return (
    <div className="flex-shrink-0 relative flex" style={{ width }}>
      <div className={`flex-1 ${side === 'right' ? 'border-l' : 'border-r'} border-slate-800 overflow-hidden`}>
        {children}
      </div>
      <div
        className={`absolute top-0 bottom-0 ${side === 'left' ? 'right-0' : 'left-0'} w-1 cursor-col-resize group flex items-center justify-center hover:bg-sky-500/20 transition-colors ${resizing ? 'bg-sky-500/30' : ''}`}
        onMouseDown={onMouseDown}
      >
        <GripVertical className="w-2.5 h-5 text-slate-700 group-hover:text-sky-400/50 opacity-0 group-hover:opacity-100 transition-opacity" />
      </div>
      <button
        onClick={onToggleCollapse}
        className={`absolute top-2 ${side === 'left' ? 'right-2' : 'left-2'} z-10 w-5 h-5 rounded-md bg-slate-800/80 text-slate-500 hover:text-slate-300 flex items-center justify-center transition-colors`}
        title="Collapse panel"
      >
        {side === 'left' ? <ChevronLeft className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
      </button>
    </div>
  );
}
