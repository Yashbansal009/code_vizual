import { useRef, useEffect, useState } from 'react';
import type { ResourceNode, Connection } from '@/types';
import { RESOURCE_CATALOG } from '@/data/resourceCatalog';
import { NODE_W, NODE_H } from '@/components/Canvas';

const CATEGORY_COLORS: Record<string, string> = {
  networking: '#38bdf8',
  compute: '#fbbf24',
  database: '#34d399',
  storage: '#4ade80',
  security: '#94a3b8',
};

interface MinimapProps {
  nodes: ResourceNode[];
  connections: Connection[];
  selectedNodeId: string | null;
  onSelect: (id: string) => void;
}

export function Minimap({ nodes, connections, selectedNodeId, onSelect }: MinimapProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState({ w: 180, h: 120 });

  useEffect(() => {
    if (ref.current) {
      setViewport({ w: ref.current.clientWidth, h: ref.current.clientHeight });
    }
  }, []);

  if (nodes.length === 0) return null;

  const xs = nodes.map((n) => n.position.x);
  const ys = nodes.map((n) => n.position.y);
  const minX = Math.min(...xs, 0);
  const minY = Math.min(...ys, 0);
  const maxX = Math.max(...xs.map((x) => x + NODE_W), 800);
  const maxY = Math.max(...ys.map((y) => y + NODE_H), 600);
  const contentW = maxX - minX;
  const contentH = maxY - minY;
  const scale = Math.min(viewport.w / contentW, viewport.h / contentH, 1);
  const offX = (viewport.w - contentW * scale) / 2 - minX * scale;
  const offY = (viewport.h - contentH * scale) / 2 - minY * scale;

  const toMini = (x: number, y: number) => ({
    x: x * scale + offX,
    y: y * scale + offY,
  });

  return (
    <div
      ref={ref}
      className="w-[180px] h-[120px] rounded-lg bg-slate-950/90 border border-slate-800 overflow-hidden relative shadow-xl"
    >
      <svg className="w-full h-full">
        {connections.map((conn) => {
          const from = nodes.find((n) => n.id === conn.from);
          const to = nodes.find((n) => n.id === conn.to);
          if (!from || !to) return null;
          const s = toMini(from.position.x + NODE_W, from.position.y + NODE_H / 2);
          const e = toMini(to.position.x, to.position.y + NODE_H / 2);
          return (
            <line key={conn.id} x1={s.x} y1={s.y} x2={e.x} y2={e.y} stroke="rgb(56 189 248 / 0.3)" strokeWidth={1} />
          );
        })}
        {nodes.map((node) => {
          const meta = RESOURCE_CATALOG[node.kind];
          const color = CATEGORY_COLORS[meta.category];
          const p = toMini(node.position.x, node.position.y);
          const w = Math.max(NODE_W * scale, 4);
          const h = Math.max(NODE_H * scale, 3);
          const isSel = node.id === selectedNodeId;
          return (
            <rect
              key={node.id}
              x={p.x}
              y={p.y}
              width={w}
              height={h}
              rx={2}
              fill={color}
              opacity={isSel ? 1 : 0.6}
              stroke={isSel ? '#fff' : 'none'}
              strokeWidth={isSel ? 1 : 0}
              className="cursor-pointer"
              onClick={() => onSelect(node.id)}
            />
          );
        })}
      </svg>
      <div className="absolute top-1 left-1.5 text-[8px] text-slate-600 font-mono uppercase tracking-wider">Minimap</div>
    </div>
  );
}
