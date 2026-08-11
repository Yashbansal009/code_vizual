import { Handle, Position } from 'reactflow';
import type { NodeProps } from 'reactflow';
import type { ResourceNodeData } from '../types';

export function ResourceNode({ data }: NodeProps<ResourceNodeData>) {
  return (
    <div style={{ padding: 10, border: '1px solid #4b5563', borderRadius: 8, background: '#fff' }}>
      <Handle type="target" position={Position.Top} />
      <strong>{data.label}</strong>
      <div style={{ fontSize: 12, color: '#6b7280' }}>{data.providerType}</div>
      <Handle type="source" position={Position.Bottom} />
      <button onClick={data.onDelete} style={{ marginTop: 8 }}>
        Delete
      </button>
    </div>
  );
}
