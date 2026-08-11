import { Handle, Position } from 'reactflow';
import type { NodeProps } from 'reactflow';
import type { ResourceNodeData } from '../types';

export function ResourceNode({ data }: NodeProps<ResourceNodeData>) {
  const getIcon = (type: string) => {
    switch (type) {
      case 'compute': return 'dns';
      case 'database': return 'database';
      case 'storage': return 'folder';
      case 'network': return 'hub';
      case 'security': return 'shield';
      case 'load_balancer': return 'alt_route';
      case 'identity': return 'badge';
      case 'monitoring': return 'analytics';
      case 'scaling': return 'expand';
      default: return 'cloud';
    }
  };

  const iconName = getIcon(data.type);

  return (
    <div className="relative w-64 rounded-xl bg-[rgba(255,255,255,0.03)] backdrop-blur-xl border border-primary shadow-[0_0_40px_rgba(6,182,212,0.15)] z-20 group text-left">
      {/* Inner Glow Line */}
      <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-primary/50 to-transparent" />

      {/* Header */}
      <div className="p-4 border-b border-white/5 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded bg-primary/10 flex items-center justify-center text-primary border border-primary/20">
            <span className="material-symbols-outlined text-[18px]">{iconName}</span>
          </div>
          <div>
            <div className="font-label-sm text-sm font-semibold text-on-surface">{data.label}</div>
            <div className="text-[10px] text-primary font-mono">{data.providerType}</div>
          </div>
        </div>
        <div className="px-2 py-0.5 rounded-full bg-[#10B981]/10 text-[#10B981] border border-[#10B981]/20 text-[10px] font-bold">
          Running
        </div>
      </div>

      {/* Node Content / Properties */}
      <div className="p-4 space-y-2 text-xs text-on-surface-variant">
        <div className="flex justify-between">
          <span>Type</span>
          <span className="text-on-surface font-semibold capitalize">{data.type}</span>
        </div>
        {Boolean(data.properties?.instance_type) && (
          <div className="flex justify-between">
            <span>Specs</span>
            <span className="text-on-surface font-mono">{String(data.properties.instance_type)}</span>
          </div>
        )}

      </div>

      {/* Action Hover overlay for Delete */}
      <button
        onClick={data.onDelete}
        className="opacity-0 group-hover:opacity-100 transition-opacity absolute -top-3 -right-3 bg-red-500/20 text-red-400 border border-red-500/30 w-6 h-6 rounded-full flex items-center justify-center text-xs hover:bg-red-500 hover:text-white"
        title="Delete Node"
      >
        ✕
      </button>

      {/* Handles */}
      <Handle type="target" position={Position.Left} className="!w-3.5 !h-3.5 !bg-primary !border-2 !border-[#051424]" />
      <Handle type="source" position={Position.Right} className="!w-3.5 !h-3.5 !bg-primary !border-2 !border-[#051424]" />
    </div>
  );
}
