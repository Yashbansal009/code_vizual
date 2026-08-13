import { useEffect, useMemo, useState } from 'react';
import ReactFlow, { Background, Controls, MiniMap, addEdge, reconnectEdge, useEdgesState, useNodesState } from 'reactflow';
import 'reactflow/dist/style.css';
import './styles.css';
import { ArchitectureService } from './services/api';
import { ResourceNode } from './components/ResourceNode';
import { useDesignerStore } from './store/designerStore';
import { Architecture, ResourceNodeData } from './types';

const nodeTypes = { resourceNode: ResourceNode };

type ResourceCategory = 'Compute' | 'Storage' | 'Network' | 'Security';

type ResourceOption = {
  id: string;
  label: string;
  subLabel: string;
  type: string;
  providerType: string;
  category: ResourceCategory;
  icon: string;
};

export function App() {
  const { provider, region, setProvider, setRegion, reset } = useDesignerStore();
  const [leftWidth, setLeftWidth] = useState(288);
  const [rightWidth, setRightWidth] = useState(320);
  const [isLeftCollapsed, setIsLeftCollapsed] = useState(false);
  const [isRightCollapsed, setIsRightCollapsed] = useState(false);
  const [isResizingLeft, setIsResizingLeft] = useState(false);
  const [isResizingRight, setIsResizingRight] = useState(false);
  const [minimapPosition, setMinimapPosition] = useState<'bottom-right' | 'bottom-left' | 'top-right' | 'top-left'>('bottom-right');
  const [showMiniMap, setShowMiniMap] = useState(true);

  const cycleMiniMapPosition = () => {
    const positions: Array<'bottom-right' | 'bottom-left' | 'top-left' | 'top-right'> = [
      'bottom-right',
      'bottom-left',
      'top-left',
      'top-right',
    ];
    const nextIdx = (positions.indexOf(minimapPosition) + 1) % positions.length;
    setMinimapPosition(positions[nextIdx]);
  };

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (isResizingLeft) {
        const newWidth = Math.min(Math.max(e.clientX, 220), 600);
        setLeftWidth(newWidth);
      } else if (isResizingRight) {
        const newWidth = Math.min(Math.max(window.innerWidth - e.clientX, 220), 600);
        setRightWidth(newWidth);
      }
    };

    const handleMouseUp = () => {
      setIsResizingLeft(false);
      setIsResizingRight(false);
    };

    if (isResizingLeft || isResizingRight) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    }
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isResizingLeft, isResizingRight]);

  const [nodes, setNodes, onNodesChange] = useNodesState([
    {
      id: 'igw-1',
      type: 'resourceNode',
      position: { x: 100, y: 170 },
      data: {
        label: 'Internet Gateway',
        type: 'network',
        providerType: 'aws_internet_gateway',
        properties: {},
        onDelete: () => setNodes((current) => current.filter((n) => n.id !== 'igw-1')),
      } as ResourceNodeData,
    },
    {
      id: 'ec2-1',
      type: 'resourceNode',
      position: { x: 500, y: 220 },
      data: {
        label: 'Web Server 01',
        type: 'compute',
        providerType: 'aws_instance',
        properties: { instance_type: 't3.medium' },
        onDelete: () => setNodes((current) => current.filter((n) => n.id !== 'ec2-1')),
      } as ResourceNodeData,
    },
  ]);

  const [edges, setEdges, onEdgesChange] = useEdgesState([
    { id: 'e1-2', source: 'igw-1', target: 'ec2-1', animated: true },
  ]);

  const [projectName, setProjectName] = useState('Web Server 01 Project');
  const [status, setStatus] = useState('Operational');
  const [architectures, setArchitectures] = useState<any[]>([]);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>('ec2-1');
  const [activeTab, setActiveTab] = useState<ResourceCategory>('Compute');
  const [history, setHistory] = useState<Array<{ id: string; title: string; time: string }>>([
    { id: '1', title: 'Changed Instance Type', time: '2 mins ago by You' },
    { id: '2', title: "Added 'Web Server 01'", time: '15 mins ago by You' },
  ]);

  useEffect(() => {
    ArchitectureService.list()
      .then(setArchitectures)
      .catch(() => setStatus('Backend Offline'));
  }, []);

  const resourceOptions = useMemo<ResourceOption[]>(
    () => [
      { id: 'ec2', label: 'EC2 Instance', subLabel: 'Virtual Server', type: 'compute', providerType: 'aws_instance', category: 'Compute', icon: 'dns' },
      { id: 'lambda', label: 'Lambda', subLabel: 'Serverless Function', type: 'compute', providerType: 'aws_lambda_function', category: 'Compute', icon: 'functions' },
      { id: 'asg', label: 'Auto Scaling', subLabel: 'Scale Group', type: 'scaling', providerType: 'aws_autoscaling_group', category: 'Compute', icon: 'expand' },

      { id: 's3', label: 'S3 Bucket', subLabel: 'Object Storage', type: 'storage', providerType: 'aws_s3_bucket', category: 'Storage', icon: 'folder' },
      { id: 'rds', label: 'RDS Database', subLabel: 'Relational Database', type: 'database', providerType: 'aws_rds_instance', category: 'Storage', icon: 'database' },

      { id: 'igw', label: 'Internet Gateway', subLabel: 'VPC Gateway', type: 'network', providerType: 'aws_internet_gateway', category: 'Network', icon: 'public' },
      { id: 'vpc', label: 'VPC Network', subLabel: 'Virtual Private Cloud', type: 'network', providerType: 'aws_vpc', category: 'Network', icon: 'hub' },
      { id: 'subnet', label: 'Subnet', subLabel: 'Network Subnet', type: 'network', providerType: 'aws_subnet', category: 'Network', icon: 'grid_view' },
      { id: 'lb', label: 'Load Balancer', subLabel: 'App Load Balancer', type: 'load_balancer', providerType: 'aws_lb', category: 'Network', icon: 'alt_route' },

      { id: 'sg', label: 'Security Group', subLabel: 'Firewall Rules', type: 'security', providerType: 'aws_security_group', category: 'Security', icon: 'shield' },
      { id: 'iam', label: 'IAM Role', subLabel: 'Identity & Access', type: 'identity', providerType: 'aws_iam_role', category: 'Security', icon: 'badge' },
    ],
    []
  );

  const activeResources = useMemo(
    () => resourceOptions.filter((item) => item.category === activeTab),
    [resourceOptions, activeTab]
  );

  const addResource = (resource: ResourceOption) => {
    const newNodeId = `${resource.id}-${Date.now()}`;
    const newNode = {
      id: newNodeId,
      type: 'resourceNode',
      position: { x: 200 + (nodes.length % 5) * 45, y: 150 + (nodes.length % 5) * 35 },
      data: {
        label: resource.label,
        type: resource.type,
        providerType: resource.providerType,
        properties: { instance_type: 't3.medium' },
        onDelete: () => setNodes((current) => current.filter((node) => node.id !== newNodeId)),
      } as ResourceNodeData,
    };
    setNodes((current) => [...current, newNode]);
    setSelectedNodeId(newNodeId);
    setHistory((prev) => [{ id: String(Date.now()), title: `Added '${resource.label}'`, time: 'Just now by You' }, ...prev]);
  };

  const handleSave = async () => {
    const architecture: Architecture = {
      version: '1.0',
      provider,
      region,
      resources: nodes.map((node) => ({
        id: node.id,
        type: node.data.type,
        provider_type: node.data.providerType,
        name: node.data.label,
        properties: node.data.properties ?? {},
        position: node.position,
      })),
      connections: edges.map((edge) => ({
        id: edge.id,
        from: edge.source,
        to: edge.target,
        relationship: 'contains',
      })),
    };

    try {
      await ArchitectureService.create(1, projectName, architecture);
      setStatus('Saved Architecture Successfully');
      const saved = await ArchitectureService.list();
      setArchitectures(saved);
    } catch {
      setStatus('Saved Locally (Backend Offline)');
    }
  };

  const handleLoad = async (id: number) => {
    try {
      const result = await ArchitectureService.get(id);
      const architecture = (result.record?.architecture_json ?? result.architecture_json) as Architecture;
      setNodes(
        architecture.resources.map((resource) => ({
          id: resource.id,
          type: 'resourceNode',
          position: resource.position,
          data: {
            label: resource.name,
            type: resource.type,
            providerType: resource.provider_type,
            properties: resource.properties ?? {},
            onDelete: () => setNodes((current) => current.filter((n) => n.id !== resource.id)),
          } as ResourceNodeData,
        }))
      );
      setEdges(
        architecture.connections.map((connection) => ({
          id: connection.id,
          source: connection.from,
          target: connection.to,
          animated: true,
        }))
      );
      if (architecture.provider) setProvider(architecture.provider);
      if (architecture.region) setRegion(architecture.region);
      if (result.name) setProjectName(result.name);
      setStatus(`Loaded Architecture #${id}`);
    } catch {
      setStatus('Failed to load project');
    }
  };

  const selectedNode = nodes.find((node) => node.id === selectedNodeId);

  const updateSelectedNode = (updates: Partial<ResourceNodeData>) => {
    if (!selectedNodeId) return;
    setNodes((current) =>
      current.map((node) =>
        node.id === selectedNodeId
          ? { ...node, data: { ...node.data, ...updates } }
          : node
      )
    );
    if (updates.properties?.instance_type) {
      setHistory((prev) => [{ id: String(Date.now()), title: 'Changed Instance Type', time: 'Just now by You' }, ...prev]);
    }
  };

  return (
    <div className="bg-background text-on-background h-screen w-screen overflow-hidden font-body-md text-body-md select-none relative flex flex-col">
      <div className="ambient-glow" />
      {(isResizingLeft || isResizingRight) && (
        <div className="fixed inset-0 z-50 cursor-col-resize select-none" />
      )}

      {/* TOP APP BAR HEADER */}
      <header className="fixed w-full top-0 z-50 border-b border-white/10 shadow-[0_0_40px_rgba(0,240,255,0.05)] bg-surface/30 backdrop-blur-xl flex justify-between items-center px-gutter h-20">
        <div className="flex items-center gap-6">
          <span
            className="material-symbols-outlined text-primary-container text-3xl"
            data-weight="fill"
            style={{ fontVariationSettings: "'FILL' 1" }}
          >
            cloud_queue
          </span>
          <span className="font-headline-md text-headline-md font-bold text-primary-container tracking-tight">
            Cloud Vizual
          </span>
          <div className="h-6 w-px bg-white/10 mx-4" />

          {/* Context Pills */}
          <div className="flex gap-4 font-label-sm text-label-sm">
            <div className="px-4 py-2 rounded-full bg-surface-container-high/50 border border-white/5 text-on-surface-variant flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-[#FF9900]" />
              <select
                value={provider}
                onChange={(e) => setProvider(e.target.value)}
                className="bg-transparent border-none text-on-surface focus:outline-none cursor-pointer"
              >
                <option value="aws" className="bg-surface">AWS</option>
              </select>
            </div>
            <div className="px-4 py-2 rounded-full bg-surface-container-high/50 border border-white/5 text-on-surface-variant">
              <select
                value={region}
                onChange={(e) => setRegion(e.target.value)}
                className="bg-transparent border-none text-on-surface focus:outline-none cursor-pointer"
              >
                <option value="ap-south-1" className="bg-surface">ap-south-1</option>
                <option value="us-east-1" className="bg-surface">us-east-1</option>
                <option value="eu-west-1" className="bg-surface">eu-west-1</option>
              </select>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={cycleMiniMapPosition}
            className="px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-on-surface-variant hover:text-primary-container hover:bg-white/10 transition-all flex items-center gap-2 text-xs font-semibold"
            title={`Move MiniMap corner (Current: ${minimapPosition})`}
          >
            <span className="material-symbols-outlined text-[18px]">open_with</span>
            <span className="hidden lg:inline">MiniMap ({minimapPosition})</span>
          </button>

          <button
            onClick={() => setShowMiniMap(!showMiniMap)}
            className="px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-on-surface-variant hover:text-primary-container hover:bg-white/10 transition-all flex items-center gap-2 text-xs font-semibold"
            title={showMiniMap ? "Hide MiniMap" : "Show MiniMap"}
          >
            <span className="material-symbols-outlined text-[18px]">{showMiniMap ? 'map' : 'visibility_off'}</span>
            <span className="hidden lg:inline">{showMiniMap ? 'Hide Map' : 'Show Map'}</span>
          </button>

          <div className="h-6 w-px bg-white/10 mx-1" />

          <button
            onClick={() => setNodes([])}
            className="p-3 rounded-lg text-on-surface-variant hover:bg-white/5 transition-colors"
            title="Undo / Clear Canvas"
          >
            <span className="material-symbols-outlined">undo</span>
          </button>
          <button
            onClick={() => reset()}
            className="p-3 rounded-lg text-on-surface-variant hover:bg-white/5 transition-colors"
            title="Redo / Reset"
          >
            <span className="material-symbols-outlined">redo</span>
          </button>
          <button
            onClick={handleSave}
            className="p-3 rounded-lg text-on-surface-variant hover:bg-white/5 transition-colors"
            title="Quick Run"
          >
            <span className="material-symbols-outlined">play_arrow</span>
          </button>
          {/* Save Architecture Button */}
          <button
            onClick={handleSave}
            className="px-8 py-3 ml-2 rounded-lg bg-primary-container text-on-primary-container font-label-sm text-label-sm font-bold shadow-[0_0_20px_rgba(0,240,255,0.4)] hover:bg-primary transition-all active:scale-95 flex items-center gap-3"
          >
            <span className="material-symbols-outlined text-[18px]">save</span>
            Save Architecture
          </button>
        </div>
      </header>

      {/* MAIN APP AREA */}
      <div className="flex-1 flex mt-20 mb-8 relative w-full h-[calc(100vh-7rem)]">
        {/* SHARED COMPONENT: NavigationDrawer (Left Sidebar) */}
        {!isLeftCollapsed && (
          <nav
            style={{ width: `${leftWidth}px` }}
            className="h-full border-r border-white/10 flat bg-surface-container-low/30 backdrop-blur-xl flex flex-col z-40 relative shrink-0 transition-none overflow-hidden"
          >
            <div className="p-4 border-b border-white/5 flex justify-between items-center min-w-0">
              <h2 className="font-headline-md text-headline-md text-primary-container truncate">Resources</h2>
              <button
                onClick={() => setIsLeftCollapsed(true)}
                className="p-2 rounded-lg hover:bg-white/5 text-on-surface-variant transition-colors shrink-0"
                title="Collapse Resources panel"
              >
                <span className="material-symbols-outlined text-[20px]">chevron_left</span>
              </button>
            </div>

            {/* Nav Tabs */}
            <div className="flex w-full border-b border-white/5 gap-1 p-2 overflow-x-auto min-w-0">
              {(['Compute', 'Storage', 'Network'] as ResourceCategory[]).map((cat) => (
                <button
                  key={cat}
                  onClick={() => setActiveTab(cat)}
                  className={`flex-1 min-w-0 py-2.5 px-1.5 rounded-lg font-label-sm text-xs transition-colors flex flex-col items-center gap-1 shrink-0 ${
                    activeTab === cat
                      ? 'bg-primary-container/10 text-primary-container font-semibold'
                      : 'text-on-surface-variant hover:bg-white/5'
                  }`}
                >
                  <span className="material-symbols-outlined text-[18px]">
                    {cat === 'Compute' ? 'memory' : cat === 'Storage' ? 'database' : 'hub'}
                  </span>
                  <span className="truncate w-full text-center text-[11px]">{cat}</span>
                </button>
              ))}
            </div>

            {/* Resource Palette */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3 min-w-0">
              {activeResources.map((resource) => (
                <div
                  key={resource.id}
                  onClick={() => addResource(resource)}
                  className="group p-3 rounded-xl bg-[rgba(255,255,255,0.03)] border border-[rgba(255,255,255,0.08)] hover:border-primary-container/50 hover:bg-surface-container/50 transition-all cursor-grab flex items-center justify-between min-w-0"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded bg-[#FF9900]/10 border border-[#FF9900]/20 flex items-center justify-center text-[#FF9900] shrink-0">
                      <span className="material-symbols-outlined text-[18px]">{resource.icon}</span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="font-label-sm text-label-sm text-on-surface mb-0.5 truncate">{resource.label}</div>
                      <div className="text-[11px] text-on-surface-variant truncate">{resource.subLabel}</div>
                    </div>
                  </div>
                  <button className="opacity-0 group-hover:opacity-100 p-1.5 rounded-lg hover:bg-white/10 text-on-surface-variant transition-all shrink-0">
                    <span className="material-symbols-outlined text-[16px]">add</span>
                  </button>
                </div>
              ))}
            </div>
          </nav>
        )}

        {/* Drag Resizer for Left Sidebar */}
        {!isLeftCollapsed && (
          <div
            onMouseDown={(e) => {
              e.preventDefault();
              setIsResizingLeft(true);
            }}
            className="w-1.5 hover:w-2 bg-white/10 hover:bg-primary-container/80 cursor-col-resize z-40 transition-all flex items-center justify-center shrink-0 group select-none"
            title="Drag left/right to resize Resources panel"
          >
            <div className="w-0.5 h-8 bg-white/30 group-hover:bg-primary-container rounded-full" />
          </div>
        )}

        {/* CENTRAL CANVAS */}
        <main className="flex-1 relative overflow-hidden bg-dot-grid">
          {/* Expand floating buttons */}
          {isLeftCollapsed && (
            <button
              onClick={() => setIsLeftCollapsed(false)}
              className="absolute top-4 left-4 z-40 px-3 py-2 rounded-xl bg-surface-container-high/90 border border-white/10 text-primary-container backdrop-blur-md hover:bg-surface-container-high transition-all flex items-center gap-2 text-xs font-semibold shadow-lg cursor-pointer"
              title="Open Resources panel"
            >
              <span className="material-symbols-outlined text-[18px]">chevron_right</span>
              Resources
            </button>
          )}

          {isRightCollapsed && (
            <button
              onClick={() => setIsRightCollapsed(false)}
              className="absolute top-4 right-4 z-40 px-3 py-2 rounded-xl bg-surface-container-high/90 border border-white/10 text-primary-container backdrop-blur-md hover:bg-surface-container-high transition-all flex items-center gap-2 text-xs font-semibold shadow-lg cursor-pointer"
              title="Open Inspector panel"
            >
              Inspector
              <span className="material-symbols-outlined text-[18px]">chevron_left</span>
            </button>
          )}

          {/* ReactFlow Canvas */}

          <ReactFlow
            nodes={nodes}
            edges={edges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            proOptions={{ hideAttribution: true }}
            onConnect={(params) => setEdges((current) => addEdge({ ...params, animated: true }, current))}
            onReconnect={(oldEdge, newConnection) => setEdges((els) => reconnectEdge(oldEdge, newConnection, els))}
            onEdgeClick={(_, edge) => {
              setEdges((current) => current.filter((e) => e.id !== edge.id));
              setStatus('Connection removed');
            }}
            onNodeClick={(_, node) => setSelectedNodeId(node.id)}
            onPaneClick={() => setSelectedNodeId(null)}
            nodeTypes={nodeTypes}
            deleteKeyCode={['Backspace', 'Delete']}
            fitView
          >
            {showMiniMap && (
              <MiniMap
                position={minimapPosition}
                pannable
                zoomable
                nodeColor={(node) => {
                  const type = (node.data as any)?.type;
                  if (type === 'compute') return '#00f0ff';
                  if (type === 'storage') return '#FF9900';
                  if (type === 'network') return '#10B981';
                  if (type === 'security') return '#8B5CF6';
                  return '#00f0ff';
                }}
                maskColor="rgba(19, 17, 37, 0.75)"
                nodeStrokeColor="rgba(0, 240, 255, 0.5)"
                nodeBorderRadius={4}
              />
            )}
            <Controls />
            <Background color="rgba(255,255,255,0.08)" gap={24} size={1} />
          </ReactFlow>
        </main>

        {/* Drag Resizer for Right Sidebar */}
        {!isRightCollapsed && (
          <div
            onMouseDown={(e) => {
              e.preventDefault();
              setIsResizingRight(true);
            }}
            className="w-1.5 hover:w-2 bg-white/10 hover:bg-primary-container/80 cursor-col-resize z-40 transition-all flex items-center justify-center shrink-0 group select-none"
            title="Drag left/right to resize Inspector panel"
          >
            <div className="w-0.5 h-8 bg-white/30 group-hover:bg-primary-container rounded-full" />
          </div>
        )}

        {/* RIGHT SIDEBAR: Property Inspector */}
        {!isRightCollapsed && (
          <aside
            style={{ width: `${rightWidth}px` }}
            className="h-full bg-surface-container-low/30 backdrop-blur-xl border-l border-white/10 flex flex-col z-40 relative shrink-0 transition-none overflow-hidden"
          >
            <div className="p-6 border-b border-white/5 flex justify-between items-center">
              <h2 className="font-headline-md text-headline-md text-on-surface">Inspector</h2>
              <button
                onClick={() => setIsRightCollapsed(true)}
                className="p-2 rounded-lg hover:bg-white/5 text-on-surface-variant transition-colors"
                title="Collapse Inspector panel"
              >
                <span className="material-symbols-outlined text-[20px]">chevron_right</span>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto">
              {/* Properties Section */}
              <div className="p-8 border-b border-white/5 space-y-8">
                {selectedNode ? (
                  <>
                    <div className="flex items-center gap-4 mb-6">
                      <div className="w-12 h-12 rounded-lg bg-primary-container/10 flex items-center justify-center text-primary-container border border-primary-container/20">
                        <span className="material-symbols-outlined text-[24px]">dns</span>
                      </div>
                      <div>
                        <div className="font-label-sm text-label-sm text-primary-container uppercase tracking-wider mb-1">
                          Selected Node
                        </div>
                        <div className="font-body-md text-body-md text-on-surface font-semibold">
                          {selectedNode.data.label}
                        </div>
                      </div>
                    </div>

                    {/* Input Fields */}
                    <div className="space-y-6">
                      <div>
                        <label className="block font-label-sm text-label-sm text-on-surface-variant mb-2">
                          Instance Name
                        </label>
                        <input
                          className="w-full bg-[rgba(255,255,255,0.03)] border border-[rgba(255,255,255,0.08)] rounded-xl px-4 py-3 text-on-surface font-body-md text-body-md focus:border-primary-container focus:ring-1 focus:ring-primary-container focus:outline-none transition-all placeholder:text-neutral-500"
                          type="text"
                          value={selectedNode.data.label}
                          onChange={(e) => updateSelectedNode({ label: e.target.value })}
                        />
                      </div>
                      <div>
                        <label className="block font-label-sm text-label-sm text-on-surface-variant mb-2">
                          Instance Type
                        </label>
                        <select
                          className="w-full bg-[rgba(255,255,255,0.03)] border border-[rgba(255,255,255,0.08)] rounded-xl px-4 py-3 text-on-surface font-body-md text-body-md focus:border-primary-container focus:ring-1 focus:ring-primary-container focus:outline-none transition-all appearance-none"
                          value={String(selectedNode.data.properties?.instance_type ?? 't3.medium')}
                          onChange={(e) =>
                            updateSelectedNode({
                              properties: {
                                ...(selectedNode.data.properties ?? {}),
                                instance_type: e.target.value,
                              },
                            })
                          }
                        >
                          <option className="bg-surface" value="t2.micro">t2.micro</option>
                          <option className="bg-surface" value="t3.medium">t3.medium</option>
                          <option className="bg-surface" value="t3.large">t3.large</option>
                          <option className="bg-surface" value="m5.large">m5.large</option>
                        </select>
                      </div>
                      <div>
                        <label className="block font-label-sm text-label-sm text-on-surface-variant mb-2">
                          AMI ID
                        </label>
                        <input
                          className="w-full bg-[rgba(255,255,255,0.03)] border border-[rgba(255,255,255,0.08)] rounded-xl px-4 py-3 text-on-surface font-body-md text-body-md font-mono text-sm focus:border-primary-container focus:ring-1 focus:ring-primary-container focus:outline-none transition-all"
                          type="text"
                          value="ami-0c55b159cbfafe1f0"
                          readOnly
                        />
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="text-xs text-on-surface-variant text-center py-6">
                    Select a node on canvas to inspect and edit properties.
                  </div>
                )}
              </div>

              {/* History Section & Saved Architectures */}
              <div className="p-8 space-y-6">
                {architectures.length > 0 && (
                  <div className="space-y-4 pb-4">
                    <h3 className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider mb-2">
                      Saved Architectures ({architectures.length})
                    </h3>
                    {architectures.map((entry) => (
                      <div key={entry.id} className="p-4 rounded-xl border border-white/5 bg-[rgba(255,255,255,0.02)] flex justify-between items-center">
                        <div>
                          <div className="font-label-sm text-sm text-on-surface font-semibold">{entry.name}</div>
                          <div className="text-[11px] text-on-surface-variant">ID: #{entry.id}</div>
                        </div>
                        <button
                          onClick={() => handleLoad(entry.id)}
                          className="px-3 py-1.5 rounded-lg bg-primary-container/10 border border-primary-container/20 text-primary-container font-label-sm text-xs hover:bg-primary-container/20 transition-all"
                        >
                          Load
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <h3 className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider mb-2">
                  Project History
                </h3>
                <div className="space-y-6 relative before:absolute before:inset-0 before:ml-[11px] before:-translate-x-px md:before:mx-auto md:before:translate-x-0 before:h-full before:w-0.5 before:bg-gradient-to-b before:from-transparent before:via-white/10 before:to-transparent">
                  {history.map((item, idx) => (
                    <div key={item.id} className={`relative flex items-center justify-between md:justify-normal md:odd:flex-row-reverse group ${idx === 0 ? 'is-active' : ''}`}>
                      <div className={`flex items-center justify-center w-6 h-6 rounded-full border shrink-0 md:order-1 md:group-odd:-translate-x-1/2 md:group-even:translate-x-1/2 relative z-10 ${
                        idx === 0
                          ? 'border-primary-container bg-surface text-primary-container shadow-[0_0_10px_rgba(0,240,255,0.5)]'
                          : 'border-white/20 bg-surface text-on-surface-variant'
                      }`}>
                        {idx === 0 && <span className="w-2 h-2 bg-primary-container rounded-full" />}
                      </div>
                      <div className={`w-[calc(100%-3rem)] md:w-[calc(50%-1.5rem)] p-4 rounded-xl border ml-4 md:ml-0 ${
                        idx === 0
                          ? 'border-white/5 bg-[rgba(255,255,255,0.02)]'
                          : 'border-transparent hover:border-white/5 hover:bg-[rgba(255,255,255,0.01)] transition-colors'
                      }`}>
                        <div className={`font-label-sm text-label-sm mb-1 ${idx === 0 ? 'text-on-surface' : 'text-on-surface-variant group-hover:text-on-surface transition-colors'}`}>
                          {item.title}
                        </div>
                        <div className={`text-[11px] ${idx === 0 ? 'text-on-surface-variant' : 'text-on-surface-variant/50'}`}>
                          {item.time}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </aside>
        )}
      </div>

      {/* SHARED COMPONENT: Footer */}
      <footer className="fixed bottom-0 left-0 w-full h-8 px-4 flex justify-between items-center z-50 bg-surface-container-lowest/50 backdrop-blur-md border-t border-white/10 font-label-sm text-label-sm cursor-default">
        <div className="text-on-surface-variant">© 2024 • College Project Portfolio</div>
        <div className="flex items-center gap-6">
          <div className="flex items-center gap-2 hover:text-primary-container transition-colors text-on-surface-variant">
            <span className="w-2 h-2 rounded-full bg-[#10B981] shadow-[0_0_8px_rgba(16,185,129,0.8)]" />
            System Status: {status}
          </div>
          <div className="text-on-surface-variant hover:text-primary-container transition-colors">v1.0.0-edu</div>
        </div>
      </footer>
    </div>
  );
}

export default App;
