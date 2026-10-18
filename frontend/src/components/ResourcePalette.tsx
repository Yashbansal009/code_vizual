import { useState, useMemo } from 'react';
import type { ResourceKind } from '@/types';
import { RESOURCE_CATALOG, CATALOG_ORDER } from '@/data/resourceCatalog';
import { ResourceIcon } from '@/components/ResourceIcon';
import { Search, X } from 'lucide-react';

const CATEGORY_LABELS: Record<string, string> = {
  networking: 'Network',
  compute: 'Compute',
  database: 'Database',
  storage: 'Storage',
  security: 'Security',
};

const ALL_CATEGORIES = ['networking', 'compute', 'database', 'storage', 'security'];

const ACCENT_CLASSES: Record<string, string> = {
  sky: 'hover:border-sky-500/60 hover:bg-sky-500/10 text-sky-300',
  cyan: 'hover:border-cyan-500/60 hover:bg-cyan-500/10 text-cyan-300',
  orange: 'hover:border-orange-500/60 hover:bg-orange-500/10 text-orange-300',
  amber: 'hover:border-amber-500/60 hover:bg-amber-500/10 text-amber-300',
  yellow: 'hover:border-yellow-500/60 hover:bg-yellow-500/10 text-yellow-300',
  emerald: 'hover:border-emerald-500/60 hover:bg-emerald-500/10 text-emerald-300',
  green: 'hover:border-green-500/60 hover:bg-green-500/10 text-green-300',
  slate: 'hover:border-slate-500/60 hover:bg-slate-500/10 text-slate-300',
};

interface PaletteProps {
  onAddResource: (kind: ResourceKind) => void;
}

export function ResourcePalette({ onAddResource }: PaletteProps) {
  const [search, setSearch] = useState('');
  const [activeCats, setActiveCats] = useState<Set<string>>(new Set(ALL_CATEGORIES));

  const toggleCat = (cat: string) => {
    setActiveCats((prev) => {
      const next = new Set(prev);
      if (next.has(cat)) next.delete(cat);
      else next.add(cat);
      return next;
    });
  };

  const filtered = useMemo(() => {
    return CATALOG_ORDER.filter((k) => {
      const meta = RESOURCE_CATALOG[k];
      if (!activeCats.has(meta.category)) return false;
      if (search) {
        const q = search.toLowerCase();
        if (!meta.label.toLowerCase().includes(q) && !meta.description.toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }, [search, activeCats]);

  const grouped = useMemo(() => {
    const map = new Map<string, ResourceKind[]>();
    for (const k of filtered) {
      const cat = RESOURCE_CATALOG[k].category;
      if (!map.has(cat)) map.set(cat, []);
      map.get(cat)!.push(k);
    }
    return ALL_CATEGORIES.filter((c) => map.has(c)).map((c) => ({ cat: c, kinds: map.get(c)! }));
  }, [filtered]);

  return (
    <div className="w-full h-full bg-slate-900 flex flex-col">
      <div className="px-3 py-2.5 border-b border-slate-800">
        <h2 className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider mb-2">Resources</h2>
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-600" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search resources..."
            className="w-full bg-slate-800/60 border border-slate-700/60 rounded-lg pl-8 pr-7 py-1.5 text-xs text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-sky-500/50 transition-colors"
          />
          {search && (
            <button
              onClick={() => setSearch('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-600 hover:text-slate-400"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Category filter pills */}
      <div className="px-3 py-2 border-b border-slate-800 flex flex-wrap gap-1">
        {ALL_CATEGORIES.map((cat) => (
          <button
            key={cat}
            onClick={() => toggleCat(cat)}
            className={`px-2 py-0.5 rounded-full text-[10px] font-medium transition-all ${
              activeCats.has(cat)
                ? 'bg-sky-500/20 text-sky-300 border border-sky-500/30'
                : 'bg-slate-800 text-slate-600 border border-slate-700/50'
            }`}
          >
            {CATEGORY_LABELS[cat]}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto p-2.5 space-y-3">
        {grouped.length === 0 ? (
          <p className="text-xs text-slate-600 text-center py-8">No resources match your search</p>
        ) : (
          grouped.map(({ cat, kinds }) => (
            <div key={cat}>
              <h3 className="text-[9px] font-semibold text-slate-600 uppercase tracking-wider mb-1.5 px-1">
                {CATEGORY_LABELS[cat]}
              </h3>
              <div className="space-y-1">
                {kinds.map((kind) => {
                  const meta = RESOURCE_CATALOG[kind];
                  return (
                    <div
                      key={kind}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData('application/resource-kind', kind);
                        e.dataTransfer.effectAllowed = 'copy';
                      }}
                      onClick={() => onAddResource(kind)}
                      className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-lg border border-slate-800 bg-slate-800/30 ${ACCENT_CLASSES[meta.accent]} transition-all text-left cursor-grab active:cursor-grabbing group`}
                    >
                      <div className="w-7 h-7 rounded-lg bg-slate-800 flex items-center justify-center flex-shrink-0 group-hover:scale-110 transition-transform">
                        <ResourceIcon name={meta.icon} className="w-3.5 h-3.5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-[11px] font-medium text-slate-200 truncate">{meta.label}</p>
                        <p className="text-[9px] text-slate-500 truncate">{meta.description}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </div>
      <div className="px-3 py-2 border-t border-slate-800 text-[9px] text-slate-600">
        Drag to canvas or click to add
      </div>
    </div>
  );
}
