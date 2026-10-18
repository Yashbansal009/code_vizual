import { useState } from 'react';
import { TEMPLATE_LIST, buildTemplate } from '@/data/templates';
import type { StarterTemplateId } from '@/types';
import { X, FileText, Box, Layers, ArrowRight } from 'lucide-react';

interface NewArchModalProps {
  open: boolean;
  onClose: () => void;
  onCreate: (templateId: StarterTemplateId, name: string) => void;
}

const TEMPLATE_ICONS: Record<StarterTemplateId, typeof FileText> = {
  blank: FileText,
  basic: Box,
  threetier: Layers,
};

export function NewArchitectureModal({ open, onClose, onCreate }: NewArchModalProps) {
  const [selected, setSelected] = useState<StarterTemplateId>('blank');
  const [name, setName] = useState('');

  if (!open) return null;

  const handleCreate = () => {
    const tpl = buildTemplate(selected);
    onCreate(selected, name.trim() || tpl.name);
    setName('');
    setSelected('blank');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div
        className="w-full max-w-lg bg-slate-900 rounded-2xl border border-slate-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-800 flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-sky-500/15 text-sky-400 flex items-center justify-center">
            <Layers className="w-5 h-5" />
          </div>
          <div className="flex-1">
            <h2 className="text-sm font-semibold text-slate-100">New Architecture</h2>
            <p className="text-[11px] text-slate-500">Choose a starter template or start blank</p>
          </div>
          <button onClick={onClose} className="text-slate-500 hover:text-slate-300 transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-3 gap-3">
            {TEMPLATE_LIST.map((tpl) => {
              const Icon = TEMPLATE_ICONS[tpl.id];
              const isSel = selected === tpl.id;
              const built = buildTemplate(tpl.id);
              return (
                <button
                  key={tpl.id}
                  onClick={() => setSelected(tpl.id)}
                  className={`flex flex-col items-center text-center p-3 rounded-xl border-2 transition-all ${
                    isSel
                      ? 'border-sky-500 bg-sky-500/10'
                      : 'border-slate-800 bg-slate-800/30 hover:border-slate-700'
                  }`}
                >
                  <div className={`w-10 h-10 rounded-lg flex items-center justify-center mb-2 ${isSel ? 'bg-sky-500/20 text-sky-300' : 'bg-slate-800 text-slate-500'}`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <p className={`text-xs font-semibold mb-0.5 ${isSel ? 'text-sky-300' : 'text-slate-300'}`}>{tpl.name}</p>
                  <p className="text-[10px] text-slate-500 leading-tight">{tpl.description}</p>
                  <p className="text-[9px] text-slate-600 mt-1.5">{built.nodes.length} resources</p>
                </button>
              );
            })}
          </div>

          <div>
            <label className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider mb-1.5 block">
              Project Name
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="My Architecture"
              onKeyDown={(e) => { if (e.key === 'Enter') handleCreate(); }}
              className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-500 transition-colors"
            />
          </div>

          <button
            onClick={handleCreate}
            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-white text-sm font-medium transition-colors"
          >
            Create Architecture
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
