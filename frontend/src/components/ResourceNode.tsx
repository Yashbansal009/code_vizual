import { Handle, Position } from 'reactflow';
import type { NodeProps } from 'reactflow';
import type { ResourceNodeData } from '../types';

export function ResourceNode({ data, selected }: NodeProps<ResourceNodeData>) {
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
    <div
      className={`relative w-64 rounded-xl bg-[rgba(255,255,255,0.03)] backdrop-blur-xl border ${
        selected ? 'border-primary-container shadow-[0_0_40px_rgba(0,240,255,0.25)]' : 'border-[rgba(255,255,255,0.08)] hover:border-white/20'
      } shadow-[0_10px_30px_rgba(0,0,0,0.5)] z-20 group text-left transition-all duration-200`}
    >
      {/* Inner Glow Line */}
      <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-primary-container/50 to-transparent" />

      {/* Header */}
      <div className="p-5 border-b border-white/5 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded bg-primary-container/10 border border-primary-container/20 flex items-center justify-center text-primary-container">
            <span className="material-symbols-outlined text-[20px]">{iconName}</span>
          </div>
          <div>
            <div className="font-label-sm text-label-sm text-on-surface mb-0.5">{data.label}</div>
            <div className="text-[11px] text-primary-container font-mono">{data.providerType}</div>
          </div>
        </div>
        <div className="px-3 py-1 rounded-full bg-[#10B981]/10 text-[#10B981] border border-[#10B981]/20 font-label-sm text-[11px]">
          Running
        </div>
      </div>

      {/* Node Content Properties */}
      <div className="p-5 space-y-3 font-label-sm text-label-sm text-on-surface-variant">
        {Boolean(data.properties?.instance_type) && (
          <div className="flex justify-between">
            <span>Type</span>
            <span className="text-on-surface font-mono">{String(data.properties.instance_type)}</span>
          </div>
        )}
        <div className="flex justify-between">
          <span>IP</span>
          <span className="text-on-surface">192.168.1.100</span>
        </div>
        <div className="flex justify-between">
          <span>VPC</span>
          <span className="text-on-surface">vpc-main-east</span>
        </div>
      </div>

      {/* Delete Action on Hover */}
      <button
        onClick={(e) => {
          e.stopPropagation();
          data.onDelete?.();
        }}
        className="opacity-0 group-hover:opacity-100 transition-opacity absolute -top-3 -right-3 bg-red-500/20 text-red-400 border border-red-500/30 w-6 h-6 rounded-full flex items-center justify-center text-xs hover:bg-red-500 hover:text-white z-30"
        title="Delete Node"
      >
        ✕
      </button>

      {/* Connection Handles */}
      <Handle
        type="target"
        position={Position.Left}
        className="!w-2.5 !h-2.5 !bg-primary-container !border-none !box-shadow-[0_0_10px_rgba(0,240,255,0.8)] cursor-crosshair"
      />
      <Handle
        type="source"
        position={Position.Right}
        className="!w-2.5 !h-2.5 !bg-primary-container !border-none !box-shadow-[0_0_10px_rgba(0,240,255,0.8)] cursor-crosshair"
      />
    </div>
  );
}
