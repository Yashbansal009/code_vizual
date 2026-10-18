import { X, Keyboard } from 'lucide-react';

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUTS: { keys: string[]; label: string }[] = [
  { keys: ['Ctrl', 'Z'], label: 'Undo' },
  { keys: ['Ctrl', 'Y'], label: 'Redo' },
  { keys: ['Ctrl', 'S'], label: 'Save project' },
  { keys: ['Delete'], label: 'Remove selected node or edge' },
  { keys: ['Backspace'], label: 'Remove selected node or edge' },
  { keys: ['?'], label: 'Show this help' },
  { keys: ['Esc'], label: 'Close panels / modals' },
  { keys: ['Drag', '+', 'Drop'], label: 'Drag resource cards from sidebar to canvas' },
  { keys: ['Drag'], label: 'Drag from right handle to left handle to connect' },
  { keys: ['Drag'], label: 'Drag edge endpoint to reconnect' },
  { keys: ['Click'], label: 'Click an edge to select, then Delete to remove' },
  { keys: ['Ctrl', 'Scroll'], label: 'Zoom in / out on canvas' },
];

export function KeyboardShortcutsModal({ open, onClose }: ShortcutsModalProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div
        className="w-full max-w-md bg-slate-900 rounded-2xl border border-slate-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-800 flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-slate-800 text-slate-400 flex items-center justify-center">
            <Keyboard className="w-5 h-5" />
          </div>
          <div className="flex-1">
            <h2 className="text-sm font-semibold text-slate-100">Keyboard Shortcuts</h2>
            <p className="text-[11px] text-slate-500">Press ? anytime to open this</p>
          </div>
          <button onClick={onClose} className="text-slate-500 hover:text-slate-300 transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 max-h-[60vh] overflow-y-auto">
          <div className="space-y-1">
            {SHORTCUTS.map((s, i) => (
              <div key={i} className="flex items-center justify-between py-2 px-2 rounded-lg hover:bg-slate-800/40 transition-colors">
                <span className="text-xs text-slate-300">{s.label}</span>
                <div className="flex items-center gap-1">
                  {s.keys.map((k, j) => (
                    <span key={j} className="px-2 py-0.5 rounded-md bg-slate-800 border border-slate-700 text-[10px] font-mono text-slate-400">
                      {k}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
