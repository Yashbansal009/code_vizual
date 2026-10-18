import { useState, useRef, useEffect } from 'react';
import type { Project } from '@/types';
import { Plus, X, Check, Pencil } from 'lucide-react';

interface WorkspaceTabsProps {
  projects: Project[];
  activeId: string | null;
  onSwitch: (id: string) => void;
  onRename: (id: string, name: string) => void;
  onDelete: (id: string) => void;
  onNew: () => void;
}

export function WorkspaceTabs({ projects, activeId, onSwitch, onRename, onDelete, onNew }: WorkspaceTabsProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editingId && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [editingId]);

  const startEdit = (p: Project) => {
    setEditingId(p.id);
    setEditValue(p.name);
  };
  const commitEdit = () => {
    if (editingId) {
      onRename(editingId, editValue.trim() || 'Untitled');
      setEditingId(null);
    }
  };

  return (
    <div className="flex items-center gap-0.5 overflow-x-auto no-scrollbar">
      {projects.map((p) => {
        const isActive = p.id === activeId;
        const isEditing = editingId === p.id;
        return (
          <div
            key={p.id}
            className={`group flex items-center gap-1.5 pl-3 pr-1.5 py-1.5 rounded-md text-xs cursor-pointer transition-all flex-shrink-0 ${
              isActive
                ? 'bg-slate-800 text-slate-100 border border-slate-700'
                : 'text-slate-500 hover:text-slate-300 hover:bg-slate-800/50 border border-transparent'
            }`}
            onClick={() => !isEditing && onSwitch(p.id)}
          >
            {isEditing ? (
              <input
                ref={inputRef}
                value={editValue}
                onChange={(e) => setEditValue(e.target.value)}
                onBlur={commitEdit}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitEdit();
                  if (e.key === 'Escape') setEditingId(null);
                }}
                onClick={(e) => e.stopPropagation()}
                className="bg-slate-900 border border-sky-500 rounded px-1 py-0 text-xs text-slate-100 focus:outline-none w-24"
              />
            ) : (
              <>
                <span className="truncate max-w-[100px]">{p.name}</span>
                <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                  <button
                    onClick={(e) => { e.stopPropagation(); startEdit(p); }}
                    className="w-4 h-4 rounded text-slate-500 hover:text-sky-400 flex items-center justify-center"
                  >
                    <Pencil className="w-2.5 h-2.5" />
                  </button>
                  {projects.length > 1 && (
                    <button
                      onClick={(e) => { e.stopPropagation(); onDelete(p.id); }}
                      className="w-4 h-4 rounded text-slate-500 hover:text-red-400 flex items-center justify-center"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
                {isActive && !isEditing && (
                  <span className="w-1 h-1 rounded-full bg-sky-400 flex-shrink-0" />
                )}
              </>
            )}
          </div>
        );
      })}
      <button
        onClick={onNew}
        className="flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs text-slate-500 hover:text-sky-300 hover:bg-slate-800/50 transition-all flex-shrink-0"
        title="New architecture"
      >
        <Plus className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
