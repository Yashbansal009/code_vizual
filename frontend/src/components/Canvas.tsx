import { useRef, useState, useCallback, useEffect } from 'react';
import type { ResourceNode, Connection, ResourceKind } from '@/types';
import { RESOURCE_CATALOG } from '@/data/resourceCatalog';
import { ResourceIcon } from '@/components/ResourceIcon';

export const NODE_W = 190;
export const NODE_H = 110;

const CATEGORY_COLORS: Record<string, string> = {
  networking: '#38bdf8',
  compute: '#fbbf24',
  database: '#34d399',
  storage: '#4ade80',
  security: '#94a3b8',
};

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

function nodePropertySummary(node: ResourceNode): string[] {
  const c = node.config;
  switch (node.kind) {
    case 'ec2':
      return [String(c.instance_type ?? ''), c.docker_image ? 'Docker' : ''].filter(Boolean);
    case 'asg':
      return [String(c.instance_type ?? ''), `${c.desired ?? 2} instances`];
    case 'rds':
      return [String(c.engine ?? 'postgres'), String(c.instance_class ?? ''), c.multi_az ? 'Multi-AZ' : ''].filter(Boolean);
    case 'lambda':
      return [String(c.runtime ?? ''), `${c.memory ?? 256}MB`];
    case 'alb':
      return [`${c.port ?? 443}/${c.protocol ?? 'HTTPS'}`];
    case 's3':
      return [c.versioning ? 'Versioned' : '', String(c.encryption ?? '')].filter(Boolean);
    case 'vpc':
      return [String(c.cidr ?? '')];
    case 'subnet':
      return [String(c.cidr ?? ''), c.public ? 'Public' : 'Private'];
    case 'cloudfront':
      return [String(c.price_class ?? '')];
    default:
      return [];
  }
}

interface CanvasProps {
  nodes: ResourceNode[];
  connections: Connection[];
  selectedNodeId: string | null;
  selectedConnectionId: string | null;
  onSelectNode: (id: string | null) => void;
  onSelectConnection: (id: string | null) => void;
  onMoveNode: (id: string, position: { x: number; y: number }) => void;
  onDeleteNode: (id: string) => void;
  onDeleteConnection: (id: string) => void;
  onCreateConnection: (from: string, to: string) => void;
  onReconnectEdge: (connId: string, from: string, to: string) => void;
  onDropResource: (kind: ResourceKind, x: number, y: number) => void;
}

interface DragState {
  nodeId: string;
  offsetX: number;
  offsetY: number;
  moved: boolean;
}

interface ConnectState {
  from: string;
  mouseX: number;
  mouseY: number;
}

interface EdgeDragState {
  connId: string;
  end: 'from' | 'to';
  mouseX: number;
  mouseY: number;
}

export function Canvas(props: CanvasProps) {
  const {
    nodes,
    connections,
    selectedNodeId,
    selectedConnectionId,
    onSelectNode,
    onSelectConnection,
    onMoveNode,
    onDeleteNode,
    onDeleteConnection,
    onCreateConnection,
    onReconnectEdge,
    onDropResource,
  } = props;

  const svgRef = useRef<SVGSVGElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [connecting, setConnecting] = useState<ConnectState | null>(null);
  const [edgeDrag, setEdgeDrag] = useState<EdgeDragState | null>(null);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [panning, setPanning] = useState<{ startX: number; startY: number; baseX: number; baseY: number } | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const toScreen = useCallback(
    (x: number, y: number) => ({ x: x * zoom + pan.x, y: y * zoom + pan.y }),
    [pan, zoom]
  );
  const toWorld = useCallback(
    (sx: number, sy: number) => ({ x: (sx - pan.x) / zoom, y: (sy - pan.y) / zoom }),
    [pan, zoom]
  );

  const getMousePos = (e: React.MouseEvent): { x: number; y: number } => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const handleNodeMouseDown = (e: React.MouseEvent, node: ResourceNode) => {
    e.stopPropagation();
    if (connecting) {
      if (connecting.from !== node.id) onCreateConnection(connecting.from, node.id);
      setConnecting(null);
      return;
    }
    if (edgeDrag) {
      const conn = connections.find((c) => c.id === edgeDrag.connId);
      if (conn) {
        if (edgeDrag.end === 'from') onReconnectEdge(conn.id, node.id, conn.to);
        else onReconnectEdge(conn.id, conn.from, node.id);
      }
      setEdgeDrag(null);
      return;
    }
    onSelectNode(node.id);
    onSelectConnection(null);
    const pos = toWorld(...Object.values(getMousePos(e)) as [number, number]);
    setDrag({
      nodeId: node.id,
      offsetX: pos.x - node.position.x,
      offsetY: pos.y - node.position.y,
      moved: false,
    });
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (drag) {
      const pos = toWorld(...Object.values(getMousePos(e)) as [number, number]);
      onMoveNode(drag.nodeId, { x: pos.x - drag.offsetX, y: pos.y - drag.offsetY });
      if (!drag.moved) setDrag({ ...drag, moved: true });
    } else if (connecting) {
      const pos = getMousePos(e);
      setConnecting({ ...connecting, mouseX: pos.x, mouseY: pos.y });
    } else if (edgeDrag) {
      const pos = getMousePos(e);
      setEdgeDrag({ ...edgeDrag, mouseX: pos.x, mouseY: pos.y });
    } else if (panning) {
      setPan({
        x: panning.baseX + (e.clientX - panning.startX),
        y: panning.baseY + (e.clientY - panning.startY),
      });
    }
  };

  const handleMouseUp = () => {
    setDrag(null);
    setPanning(null);
    setEdgeDrag(null);
  };

  const handleSvgMouseDown = (e: React.MouseEvent) => {
    if (e.button === 0) {
      onSelectNode(null);
      onSelectConnection(null);
      setConnecting(null);
      setPanning({
        startX: e.clientX,
        startY: e.clientY,
        baseX: pan.x,
        baseY: pan.y,
      });
    }
  };

  const startConnecting = (e: React.MouseEvent, nodeId: string) => {
    e.stopPropagation();
    const pos = getMousePos(e);
    setConnecting({ from: nodeId, mouseX: pos.x, mouseY: pos.y });
  };

  const startEdgeDrag = (e: React.MouseEvent, connId: string, end: 'from' | 'to') => {
    e.stopPropagation();
    const pos = getMousePos(e);
    setEdgeDrag({ connId, end, mouseX: pos.x, mouseY: pos.y });
  };

  const handleWheel = (e: React.WheelEvent) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const delta = e.deltaY > 0 ? 0.9 : 1.1;
      setZoom((z) => Math.min(2.5, Math.max(0.3, z * delta)));
    }
  };

  // Keyboard delete
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT') return;
      if (e.key === 'Backspace' || e.key === 'Delete') {
        if (selectedConnectionId) {
          e.preventDefault();
          onDeleteConnection(selectedConnectionId);
        } else if (selectedNodeId) {
          e.preventDefault();
          onDeleteNode(selectedNodeId);
        }
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [selectedNodeId, selectedConnectionId, onDeleteNode, onDeleteConnection]);

  const getConnectionPath = (from: ResourceNode, to: ResourceNode) => {
    const s = toScreen(from.position.x + NODE_W, from.position.y + NODE_H / 2);
    const e = toScreen(to.position.x, to.position.y + NODE_H / 2);
    const dx = Math.abs(e.x - s.x) * 0.5 + 20;
    return `M ${s.x} ${s.y} C ${s.x + dx} ${s.y}, ${e.x - dx} ${e.y}, ${e.x} ${e.y}`;
  };

  // Drag-drop from palette
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    setDragOver(true);
  };
  const handleDragLeave = (e: React.DragEvent) => {
    if (e.currentTarget === e.target) setDragOver(false);
  };
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const kind = e.dataTransfer.getData('application/resource-kind') as ResourceKind;
    if (!kind) return;
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return;
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const world = toWorld(sx, sy);
    onDropResource(kind, world.x - NODE_W / 2, world.y - NODE_H / 2);
  };

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full overflow-hidden bg-slate-950"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          backgroundImage: `radial-gradient(circle, rgb(51 65 85 / 0.35) 1px, transparent 1px)`,
          backgroundSize: `${24 * zoom}px ${24 * zoom}px`,
          backgroundPosition: `${pan.x}px ${pan.y}px`,
        }}
      />

      {dragOver && (
        <div className="absolute inset-2 rounded-xl border-2 border-dashed border-sky-500/50 bg-sky-500/5 pointer-events-none z-10" />
      )}

      <svg
        ref={svgRef}
        className="absolute inset-0 w-full h-full"
        style={{ cursor: panning ? 'grabbing' : 'grab' }}
        onMouseDown={handleSvgMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        onWheel={handleWheel}
      >
        {/* Connections */}
        {connections.map((conn) => {
          const from = nodes.find((n) => n.id === conn.from);
          const to = nodes.find((n) => n.id === conn.to);
          if (!from || !to) return null;
          const path = getConnectionPath(from, to);
          const isSel = conn.id === selectedConnectionId;
          const fromPos = toScreen(from.position.x + NODE_W, from.position.y + NODE_H / 2);
          const toPos = toScreen(to.position.x, to.position.y + NODE_H / 2);
          return (
            <g key={conn.id}>
              <path
                d={path}
                fill="none"
                stroke={isSel ? '#38bdf8' : 'rgb(56 189 248 / 0.45)'}
                strokeWidth={isSel ? 3 : 2}
                className="transition-all"
              />
              {/* Invisible hit area */}
              <path
                d={path}
                fill="none"
                stroke="transparent"
                strokeWidth={16}
                className="cursor-pointer"
                onClick={(e) => { e.stopPropagation(); onSelectConnection(conn.id); onSelectNode(null); }}
              />
              {/* Edge endpoint handles */}
              <circle
                cx={fromPos.x} cy={fromPos.y} r={6}
                fill={isSel ? '#38bdf8' : '#1e293b'}
                stroke={isSel ? '#7dd3fc' : '#475569'}
                strokeWidth={1.5}
                className="cursor-pointer hover:fill-sky-500"
                onMouseDown={(e) => startEdgeDrag(e, conn.id, 'from')}
              />
              <circle
                cx={toPos.x} cy={toPos.y} r={6}
                fill={isSel ? '#38bdf8' : '#1e293b'}
                stroke={isSel ? '#7dd3fc' : '#475569'}
                strokeWidth={1.5}
                className="cursor-pointer hover:fill-sky-500"
                onMouseDown={(e) => startEdgeDrag(e, conn.id, 'to')}
              />
              {/* Delete button at midpoint when selected */}
              {isSel && (() => {
                const midX = (fromPos.x + toPos.x) / 2;
                const midY = (fromPos.y + toPos.y) / 2;
                return (
                  <foreignObject x={midX - 10} y={midY - 10} width={20} height={20} style={{ overflow: 'visible' }}>
                    <button
                      className="w-5 h-5 rounded-full bg-red-500 hover:bg-red-400 text-white flex items-center justify-center shadow-lg shadow-red-500/30 transition-colors"
                      onMouseDown={(e: React.MouseEvent) => { e.stopPropagation(); }}
                      onClick={(e: React.MouseEvent) => { e.stopPropagation(); onDeleteConnection(conn.id); onSelectConnection(null); }}
                      title="Delete connection"
                    >
                      <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><path d="M18 6 6 18M6 6l12 12"/></svg>
                    </button>
                  </foreignObject>
                );
              })()}
            </g>
          );
        })}

        {/* In-progress connection */}
        {connecting && (() => {
          const from = nodes.find((n) => n.id === connecting.from);
          if (!from) return null;
          const s = toScreen(from.position.x + NODE_W, from.position.y + NODE_H / 2);
          const dx = Math.abs(connecting.mouseX - s.x) * 0.5 + 20;
          return (
            <path
              d={`M ${s.x} ${s.y} C ${s.x + dx} ${s.y}, ${connecting.mouseX - dx} ${connecting.mouseY}, ${connecting.mouseX} ${connecting.mouseY}`}
              fill="none"
              stroke="#38bdf8"
              strokeWidth={2}
              strokeDasharray="6 4"
              className="pointer-events-none animate-pulse"
            />
          );
        })()}

        {/* Edge reconnection drag */}
        {edgeDrag && (() => {
          const conn = connections.find((c) => c.id === edgeDrag.connId);
          if (!conn) return null;
          const from = nodes.find((n) => n.id === conn.from);
          const to = nodes.find((n) => n.id === conn.to);
          if (!from || !to) return null;
          const s = edgeDrag.end === 'from'
            ? { x: connecting?.mouseX ?? edgeDrag.mouseX, y: edgeDrag.mouseY }
            : toScreen(from.position.x + NODE_W, from.position.y + NODE_H / 2);
          const e = edgeDrag.end === 'to'
            ? { x: edgeDrag.mouseX, y: edgeDrag.mouseY }
            : toScreen(to.position.x, to.position.y + NODE_H / 2);
          const dx = Math.abs(e.x - s.x) * 0.5 + 20;
          return (
            <path
              d={`M ${s.x} ${s.y} C ${s.x + dx} ${s.y}, ${e.x - dx} ${e.y}, ${e.x} ${e.y}`}
              fill="none"
              stroke="#38bdf8"
              strokeWidth={2}
              strokeDasharray="6 4"
              className="pointer-events-none"
            />
          );
        })()}

        {/* Nodes */}
        {nodes.map((node) => {
          const meta = RESOURCE_CATALOG[node.kind];
          const accent = ACCENT_CLASSES[meta.accent] ?? ACCENT_CLASSES.slate;
          const stripColor = CATEGORY_COLORS[meta.category];
          const screen = toScreen(node.position.x, node.position.y);
          const isSelected = node.id === selectedNodeId;
          const props = nodePropertySummary(node);
          const hasDocker = node.kind === 'ec2' && !!node.config.docker_image;
          const w = NODE_W * zoom;
          const h = NODE_H * zoom;
          return (
            <foreignObject
              key={node.id}
              x={screen.x}
              y={screen.y}
              width={w}
              height={h}
              className="cursor-move"
              style={{ overflow: 'visible' }}
            >
              <div
                className={`relative w-full h-full rounded-xl backdrop-blur-md border transition-all select-none group ${
                  isSelected
                    ? 'border-cyan-400/80 shadow-lg shadow-cyan-500/20 ring-1 ring-cyan-400/40'
                    : 'border-slate-700/60 hover:border-slate-600'
                }`}
                style={{
                  background: 'rgba(15, 23, 42, 0.75)',
                }}
                onMouseDown={(e) => handleNodeMouseDown(e, node)}
              >
                {/* Category left strip */}
                <div
                  className="absolute left-0 top-0 bottom-0 w-1 rounded-l-xl"
                  style={{ backgroundColor: stripColor }}
                />

                {/* Hover delete button */}
                <button
                  className="absolute top-1.5 right-1.5 w-5 h-5 rounded-md bg-slate-800/80 text-slate-500 hover:text-red-400 hover:bg-red-500/20 flex items-center justify-center transition-all opacity-0 group-hover:opacity-100 z-10"
                  onClick={(e) => { e.stopPropagation(); onDeleteNode(node.id); }}
                  title="Delete node"
                >
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M18 6 6 18M6 6l12 12"/></svg>
                </button>

                <div className="flex flex-col h-full pl-2.5 pr-2 py-2">
                  {/* Header */}
                  <div className="flex items-center gap-1.5 mb-1">
                    <div className={`w-6 h-6 rounded-md ${accent.bg} ${accent.text} flex items-center justify-center flex-shrink-0`}>
                      <ResourceIcon name={meta.icon} className="w-3.5 h-3.5" />
                    </div>
                    <span className="text-[10px] font-medium text-slate-500 truncate uppercase tracking-wide">{meta.label}</span>
                    {hasDocker && (
                      <span className="relative flex items-center gap-1 text-[8px] text-sky-300 bg-sky-500/15 px-1 py-0.5 rounded">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                        app
                      </span>
                    )}
                  </div>

                  {/* Name */}
                  <span className="text-xs font-semibold text-slate-100 truncate leading-tight">{node.name}</span>

                  {/* Property rows */}
                  <div className="mt-auto space-y-0.5">
                    {props.slice(0, 2).map((p, i) => (
                      <div key={i} className="flex items-center gap-1 text-[9px] text-slate-500 leading-tight">
                        <span className="w-1 h-1 rounded-full bg-slate-600 flex-shrink-0" />
                        <span className="truncate">{p}</span>
                      </div>
                    ))}
                  </div>

                  {/* Status dot */}
                  <div className="absolute bottom-1.5 right-2 flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-sm shadow-emerald-400/50" />
                  </div>
                </div>

                {/* Source handle (right) */}
                <div
                  className="absolute right-0 top-1/2 -translate-y-1/2 translate-x-1/2 w-3 h-3 rounded-full bg-slate-700 border-2 border-sky-500/50 hover:bg-sky-500 hover:scale-125 transition-all cursor-crosshair"
                  onMouseDown={(e) => startConnecting(e, node.id)}
                  title="Drag to connect"
                />
                {/* Target handle (left) */}
                <div
                  className="absolute left-0 top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-slate-700 border-2 border-cyan-500/50 hover:bg-cyan-500 hover:scale-125 transition-all"
                  title="Connection target"
                />
              </div>
            </foreignObject>
          );
        })}

        {/* Empty state */}
        {nodes.length === 0 && (
          <foreignObject x={0} y={0} width="100%" height="100%">
            <div className="flex flex-col items-center justify-center w-full h-full text-slate-600 pointer-events-none">
              <div className="w-16 h-16 rounded-2xl bg-slate-800/50 flex items-center justify-center mb-4">
                <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 21V9"/></svg>
              </div>
              <p className="text-sm text-slate-500 font-medium">Your canvas is empty</p>
              <p className="mt-1 text-xs text-slate-600">Drag resources from the left panel or use the AI Assistant</p>
            </div>
          </foreignObject>
        )}
      </svg>

      {connecting && (
        <div className="absolute top-4 left-1/2 -translate-x-1/2 bg-sky-500/20 text-sky-200 text-xs px-3 py-1.5 rounded-full border border-sky-500/40 backdrop-blur-sm pointer-events-none">
          Click a target resource to connect
        </div>
      )}

      {/* Zoom controls */}
      <div className="absolute bottom-4 left-4 flex items-center gap-1 bg-slate-900/80 backdrop-blur-sm rounded-lg border border-slate-800 p-1">
        <button
          onClick={() => setZoom((z) => Math.max(0.3, z - 0.1))}
          className="w-7 h-7 rounded text-slate-400 hover:text-slate-200 hover:bg-slate-800 flex items-center justify-center text-sm transition-colors"
        >−</button>
        <span className="text-[10px] text-slate-500 w-10 text-center font-mono">{Math.round(zoom * 100)}%</span>
        <button
          onClick={() => setZoom((z) => Math.min(2.5, z + 0.1))}
          className="w-7 h-7 rounded text-slate-400 hover:text-slate-200 hover:bg-slate-800 flex items-center justify-center text-sm transition-colors"
        >+</button>
        <button
          onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }}
          className="w-7 h-7 rounded text-slate-400 hover:text-slate-200 hover:bg-slate-800 flex items-center justify-center transition-colors"
          title="Reset view"
        >
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 12a9 9 0 1 0 9-9M3 12V3M3 12h9"/></svg>
        </button>
      </div>
    </div>
  );
}
