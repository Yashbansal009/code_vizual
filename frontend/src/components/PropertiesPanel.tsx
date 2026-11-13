import type { ResourceNode } from '@/types';
import { RESOURCE_CATALOG } from '@/data/resourceCatalog';
import { ResourceIcon } from '@/components/ResourceIcon';
import { DollarSign, X } from 'lucide-react';

interface PropertiesPanelProps {
  node: ResourceNode | null;
  onUpdate: (id: string, config: Record<string, string | number | boolean>) => void;
  onRename: (id: string, name: string) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}

const ACCENT_CLASSES: Record<string, { bg: string; text: string }> = {
  sky: { bg: 'bg-sky-500/15', text: 'text-sky-300' },
  cyan: { bg: 'bg-cyan-500/15', text: 'text-cyan-300' },
  orange: { bg: 'bg-orange-500/15', text: 'text-orange-300' },
  amber: { bg: 'bg-amber-500/15', text: 'text-amber-300' },
  yellow: { bg: 'bg-yellow-500/15', text: 'text-yellow-300' },
  emerald: { bg: 'bg-emerald-500/15', text: 'text-emerald-300' },
  green: { bg: 'bg-green-500/15', text: 'text-green-300' },
  slate: { bg: 'bg-slate-500/15', text: 'text-slate-300' },
};

export function PropertiesPanel({ node, onUpdate, onRename, onDelete, onClose }: PropertiesPanelProps) {
  if (!node) {
    return (
      <div className="w-full h-full bg-slate-900 flex flex-col">
        <div className="px-4 py-3 border-b border-slate-800">
          <h2 className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">Properties</h2>
        </div>
        <div className="flex-1 flex flex-col items-center justify-center text-slate-600 p-6">
          <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1"><path d="M12 2v6M12 16v6M2 12h6M16 12h6"/></svg>
          <p className="mt-3 text-xs text-center">Select a resource on the canvas to configure its properties</p>
        </div>
      </div>
    );
  }

  const meta = RESOURCE_CATALOG[node.kind];
  const accent = ACCENT_CLASSES[meta.accent] ?? ACCENT_CLASSES.slate;

  return (
    <div className="w-full h-full bg-slate-900 flex flex-col">
      <div className="px-4 py-3 border-b border-slate-800 flex items-center gap-3">
        <div className={`w-9 h-9 rounded-lg ${accent.bg} ${accent.text} flex items-center justify-center`}>
          <ResourceIcon name={meta.icon} className="w-5 h-5" />
        </div>
        <div className="flex-1 min-w-0">
          <h2 className="text-sm font-semibold text-slate-100 truncate">{meta.label}</h2>
          <p className="text-[10px] text-slate-500 truncate">{meta.description}</p>
        </div>
        <button onClick={onClose} className="text-slate-500 hover:text-slate-300 transition-colors">
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        <div>
          <label className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider mb-1.5 block">
            Resource Name
          </label>
          <input
            type="text"
            value={node.name}
            onChange={(e) => onRename(node.id, e.target.value)}
            className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-sky-500 transition-colors"
          />
        </div>

        {meta.configFields.filter((field) => {
          const src = node.config.deployment_source;
          if (field.key === 'app_port') return src !== 'none';
          if (field.key === 'docker_image') return src === 'docker';
          if (field.key === 'docker_port') return src === 'docker';
          if (field.key === 'startup_script') return src === 'script';
          if (field.key === 'git_repo_url') return src === 'git';
          if (field.key === 'git_branch') return src === 'git';
          return true;
        }).map((field, idx, arr) => (
          <>
            {/* Git section header — shown before the first git field */}
            {field.key === 'git_repo_url' && (
              <div key="git-header" className="rounded-lg bg-sky-500/10 border border-sky-500/20 px-3 py-2 flex items-center gap-2">
                <svg className="w-3.5 h-3.5 text-sky-400 flex-shrink-0" viewBox="0 0 24 24" fill="currentColor"><path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0 0 24 12c0-6.63-5.37-12-12-12z"/></svg>
                <p className="text-[10px] font-semibold text-sky-300">Git → AWS EC2 Deployment</p>
              </div>
            )}
            <div key={field.key}>
              <label className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider mb-1.5 block">
                {field.label}
              </label>
              {field.type === 'select' ? (
                <select
                  value={String(node.config[field.key] ?? field.default)}
                  onChange={(e) => onUpdate(node.id, { ...node.config, [field.key]: e.target.value })}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-sky-500 transition-colors"
                >
                  {(() => {
                    const hasGroups = field.options?.some((opt) => opt.group);
                    if (!hasGroups) {
                      return field.options?.map((opt) => (
                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                      ));
                    }
                    const groups: Record<string, typeof field.options> = {};
                    field.options?.forEach((opt) => {
                      const g = opt.group || 'Other';
                      if (!groups[g]) groups[g] = [];
                      groups[g]!.push(opt);
                    });
                    return Object.entries(groups).map(([groupName, opts]) => (
                      <optgroup key={groupName} label={groupName} className="bg-slate-900 text-slate-300 font-semibold">
                        {opts?.map((opt) => (
                          <option key={opt.value} value={opt.value} className="bg-slate-800 text-slate-100 font-normal">
                            {opt.label}
                          </option>
                        ))}
                      </optgroup>
                    ));
                  })()}
                </select>
              ) : field.type === 'boolean' ? (
                <button
                  onClick={() => onUpdate(node.id, { ...node.config, [field.key]: !node.config[field.key] })}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-lg border transition-colors ${
                    node.config[field.key] ? 'bg-sky-500/15 border-sky-500/40 text-sky-300' : 'bg-slate-800 border-slate-700 text-slate-400'
                  }`}
                >
                  <span className="text-sm">{node.config[field.key] ? 'Enabled' : 'Disabled'}</span>
                  <span className={`w-9 h-5 rounded-full relative transition-colors ${node.config[field.key] ? 'bg-sky-500' : 'bg-slate-600'}`}>
                    <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all ${node.config[field.key] ? 'left-4' : 'left-0.5'}`} />
                  </span>
                </button>
              ) : field.type === 'textarea' ? (
                <textarea
                  value={String(node.config[field.key] ?? field.default)}
                  onChange={(e) => onUpdate(node.id, { ...node.config, [field.key]: e.target.value })}
                  rows={8}
                  spellCheck={false}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-emerald-300 font-mono focus:outline-none focus:border-sky-500 transition-colors resize-y leading-relaxed"
                />
              ) : field.type === 'password' ? (
                <input
                  type="password"
                  value={String(node.config[field.key] ?? field.default)}
                  onChange={(e) => onUpdate(node.id, { ...node.config, [field.key]: e.target.value })}
                  placeholder={field.key === 'git_aws_access_key' ? 'AKIA…' : field.key === 'git_pat_token' ? 'ghp_… or glpat-…' : '••••••••••••••••'}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-sky-500 transition-colors font-mono"
                />
              ) : field.key === 'git_repo_url' ? (
                <input
                  type="url"
                  value={String(node.config[field.key] ?? field.default)}
                  onChange={(e) => onUpdate(node.id, { ...node.config, [field.key]: e.target.value })}
                  placeholder="https://github.com/your-org/your-repo"
                  autoComplete="off"
                  spellCheck={false}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-sky-500 transition-colors font-mono"
                />
              ) : (
                <input
                  type={field.type === 'number' ? 'number' : 'text'}
                  value={String(node.config[field.key] ?? field.default)}
                  onChange={(e) => onUpdate(node.id, { ...node.config, [field.key]: field.type === 'number' ? Number(e.target.value) : e.target.value })}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-sky-500 transition-colors"
                />
              )}
              {field.help && <p className="text-[10px] text-slate-600 mt-1">{field.help}</p>}
            </div>
          </>
        ))}

        <div className="flex items-center gap-2 px-3 py-2.5 rounded-lg bg-slate-800/50 border border-slate-800">
          <DollarSign className="w-4 h-4 text-emerald-400 flex-shrink-0" />
          <div className="text-xs text-slate-400">
            Est. base cost: <span className="text-emerald-300 font-medium">${meta.baseMonthlyCost}/mo</span>
          </div>
        </div>
      </div>

      <div className="p-4 border-t border-slate-800">
        <button
          onClick={() => onDelete(node.id)}
          className="w-full px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 text-sm font-medium hover:bg-red-500/20 transition-colors"
        >
          Delete Resource
        </button>
      </div>
    </div>
  );
}
