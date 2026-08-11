import { useEffect, useMemo, useState } from 'react';
import ReactFlow, { Background, Controls, MiniMap, addEdge, useEdgesState, useNodesState } from 'reactflow';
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
      position: { x: 200 + nodes.length * 35, y: 150 + nodes.length * 30 },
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
      await ArchitectureService.create(projectName, architecture);
      setStatus('Saved Architecture Successfully');
      const saved = await ArchitectureService.list();
      setArchitectures(saved);
    } catch {
      setStatus('Failed to save architecture');
    }
  };

  const handleLoad = async (id: number) => {
    try {
      const result = await ArchitectureService.get(id);
      const architecture = result.record.architecture_json as Architecture;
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
            onDelete: () => {},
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
      setProvider(architecture.provider);
      setRegion(architecture.region);
      setProjectName(result.record.name);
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
  };

  return (
    <div className="bg-background text-on-background h-screen w-screen overflow-hidden font-body-md text-body-md select-none relative flex flex-col">
      <div className="ambient-glow" />

      {/* TOP APP BAR HEADER */}
      <header className="fixed w-full top-0 z-50 border-b border-white/10 shadow-[0_0_40px_rgba(6,182,212,0.05)] bg-surface/30 backdrop-blur-xl flex justify-between items-center px-gutter h-16">
        <div className="flex items-center gap-4">
          <span
            className="material-symbols-outlined text-primary text-3xl"
            data-weight="fill"
            style={{ fontVariationSettings: "'FILL' 1" }}
          >
            cloud_queue
          </span>
          <span className="font-headline-md text-headline-md font-bold text-primary tracking-tight">
            Cloud Vizual
          </span>
          <div className="h-6 w-px bg-white/10 mx-2" />

          {/* Context Pills */}
          <div className="flex gap-2 font-label-sm text-label-sm">
            <div className="px-3 py-1.5 rounded-full bg-surface-container-high/50 border border-white/5 text-on-surface-variant flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-[#FF9900]" />
              <select
                value={provider}
                onChange={(e) => setProvider(e.target.value)}
                className="bg-transparent border-none text-on-surface focus:outline-none cursor-pointer"
              >
                <option value="aws" className="bg-surface">AWS</option>
              </select>
            </div>
            <div className="px-3 py-1.5 rounded-full bg-surface-container-high/50 border border-white/5 text-on-surface-variant">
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

        <div className="flex items-center gap-4">
          <button onClick={() => setNodes([])} className="p-2 rounded-lg text-on-surface-variant hover:bg-white/5 transition-colors" title="Clear Canvas">
            <span className="material-symbols-outlined">undo</span>
          </button>
          <button onClick={() => reset()} className="p-2 rounded-lg text-on-surface-variant hover:bg-white/5 transition-colors" title="Reset Workspace">
            <span className="material-symbols-outlined">redo</span>
          </button>
          <button onClick={handleSave} className="p-2 rounded-lg text-on-surface-variant hover:bg-white/5 transition-colors" title="Quick Run">
            <span className="material-symbols-outlined">play_arrow</span>
          </button>

          {/* Save Architecture Button */}
          <button
            onClick={handleSave}
            className="px-6 py-2 rounded-lg bg-primary-container text-on-primary-container font-label-sm text-label-sm font-bold shadow-[0_0_20px_rgba(6,182,212,0.4)] hover:bg-primary transition-all active:scale-95 flex items-center gap-2"
          >
            <span className="material-symbols-outlined text-[18px]">save</span>
            Save Architecture
          </button>
        </div>
      </header>

      {/* MAIN WORKSPACE AREA */}
      <div className="flex-1 flex mt-16 mb-8 relative w-full h-[calc(100vh-6rem)]">
        {/* LEFT SIDEBAR: NavigationDrawer */}
        <nav className="h-full w-64 border-r border-white/10 bg-surface-container-low/30 backdrop-blur-xl flex flex-col z-40 transition-all duration-200">
          <div className="p-6 border-b border-white/5">
            <h2 className="font-headline-md text-headline-md text-primary">Resources</h2>
          </div>

          {/* Nav Tabs */}
          <div className="flex w-full border-b border-white/5">
            {(['Compute', 'Storage', 'Network', 'Security'] as ResourceCategory[]).map((cat) => (
              <button
                key={cat}
                onClick={() => setActiveTab(cat)}
                className={`flex-1 py-3 text-center font-label-sm text-label-sm hover:bg-white/5 transition-colors flex flex-col items-center gap-1 border-b-2 ${
                  activeTab === cat
                    ? 'bg-primary/10 text-primary border-primary font-semibold'
                    : 'text-on-surface-variant border-transparent'
                }`}
              >
                <span className="material-symbols-outlined text-[20px]">
                  {cat === 'Compute' ? 'memory' : cat === 'Storage' ? 'database' : cat === 'Network' ? 'hub' : 'shield'}
                </span>
                {cat}
              </button>
            ))}
          </div>

          {/* Resource Palette */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {activeResources.map((resource) => (
              <div
                key={resource.id}
                onClick={() => addResource(resource)}
                className="group p-3 rounded-lg bg-[rgba(255,255,255,0.03)] border border-[rgba(255,255,255,0.08)] hover:border-primary/50 hover:bg-surface-container/50 transition-all cursor-grab flex items-center justify-between"
              >
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded bg-[#FF9900]/10 border border-[#FF9900]/20 flex items-center justify-center text-[#FF9900]">
                    <span className="material-symbols-outlined text-[18px]">{resource.icon}</span>
                  </div>
                  <div>
                    <div className="font-label-sm text-label-sm text-on-surface">{resource.label}</div>
                    <div className="text-[10px] text-on-surface-variant">{resource.subLabel}</div>
                  </div>
                </div>
                <button className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-white/10 text-on-surface-variant transition-all">
                  <span className="material-symbols-outlined text-[16px]">add</span>
                </button>
              </div>
            ))}
          </div>
        </nav>

        {/* CENTRAL CANVAS */}
        <main className="flex-1 relative overflow-hidden bg-dot-grid">
          <ReactFlow
            nodes={nodes}
            edges={edges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={(params) => setEdges((current) => addEdge({ ...params, animated: true }, current))}
            onNodeClick={(_, node) => setSelectedNodeId(node.id)}
            onPaneClick={() => setSelectedNodeId(null)}
            nodeTypes={nodeTypes}
            fitView
          >
            <MiniMap />
            <Controls />
            <Background color="rgba(255,255,255,0.08)" gap={24} size={1} />
          </ReactFlow>
        </main>

        {/* RIGHT SIDEBAR: Property Inspector */}
        <aside className="w-80 h-full bg-surface-container-low/30 backdrop-blur-xl border-l border-white/10 flex flex-col z-40">
          <div className="p-6 border-b border-white/5 flex justify-between items-center">
            <h2 className="font-headline-md text-headline-md text-on-surface">Inspector</h2>
            <span className="material-symbols-outlined text-on-surface-variant text-[20px]">tune</span>
          </div>

          <div className="flex-1 overflow-y-auto">
            {/* Properties Section */}
            <div className="p-6 border-b border-white/5 space-y-6">
              {selectedNode ? (
                <>
                  <div className="flex items-center gap-3 mb-4">
                    <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center text-primary border border-primary/20">
                      <span className="material-symbols-outlined">dns</span>
                    </div>
                    <div>
                      <div className="font-label-sm text-label-sm text-primary uppercase tracking-wider">SELECTED NODE</div>
                      <div className="font-body-md text-body-md text-on-surface font-semibold">
                        {selectedNode.data.label}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-4">
                    <div>
                      <label className="block font-label-sm text-label-sm text-on-surface-variant mb-1">Instance Name</label>
                      <input
                        className="w-full bg-[rgba(255,255,255,0.03)] border border-[rgba(255,255,255,0.08)] rounded-lg px-3 py-2 text-on-surface font-body-md text-body-md focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none transition-all placeholder:text-neutral-500"
                        type="text"
                        value={selectedNode.data.label}
                        onChange={(e) => updateSelectedNode({ label: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className="block font-label-sm text-label-sm text-on-surface-variant mb-1">Instance Type</label>
                      <select
                        className="w-full bg-[rgba(255,255,255,0.03)] border border-[rgba(255,255,255,0.08)] rounded-lg px-3 py-2 text-on-surface font-body-md text-body-md focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none transition-all appearance-none"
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
                      <label className="block font-label-sm text-label-sm text-on-surface-variant mb-1">AMI ID</label>
                      <input
                        className="w-full bg-[rgba(255,255,255,0.03)] border border-[rgba(255,255,255,0.08)] rounded-lg px-3 py-2 text-on-surface font-body-md text-body-md font-mono text-sm focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none transition-all"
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

            {/* Saved Projects & Project History */}
            <div className="p-6 space-y-4">
              {architectures.length > 0 && (
                <>
                  <h3 className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider">
                    Saved Architectures ({architectures.length})
                  </h3>
                  {architectures.map((entry) => (
                    <div key={entry.id} className="p-3 rounded-lg border border-white/5 bg-[rgba(255,255,255,0.02)] flex justify-between items-center">
                      <div>
                        <div className="font-label-sm text-xs text-on-surface font-semibold">{entry.name}</div>
                        <div className="text-[10px] text-on-surface-variant">ID: #{entry.id}</div>
                      </div>
                      <button
                        onClick={() => handleLoad(entry.id)}
                        className="px-3 py-1 rounded bg-primary/10 border border-primary/20 text-primary text-xs hover:bg-primary/20 transition-all"
                      >
                        Load
                      </button>
                    </div>
                  ))}
                </>
              )}

              <h3 className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider pt-2">
                Project History
              </h3>
              <div className="space-y-4 relative before:absolute before:inset-0 before:ml-[9px] before:h-full before:w-0.5 before:bg-gradient-to-b before:from-transparent before:via-white/10 before:to-transparent">
                {history.map((item, idx) => (
                  <div key={item.id} className="relative flex items-center">
                    <div className={`flex items-center justify-center w-5 h-5 rounded-full border shrink-0 relative z-10 ${
                      idx === 0 ? 'border-primary bg-surface text-primary shadow-[0_0_10px_rgba(6,182,212,0.5)]' : 'border-white/20 bg-surface'
                    }`}>
                      {idx === 0 && <span className="w-1.5 h-1.5 bg-primary rounded-full" />}
                    </div>
                    <div className="w-[calc(100%-2.5rem)] p-3 rounded-lg border border-white/5 bg-[rgba(255,255,255,0.02)] ml-4">
                      <div className="font-label-sm text-xs text-on-surface">{item.title}</div>
                      <div className="text-[10px] text-on-surface-variant mt-1">{item.time}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </aside>
      </div>

      {/* FOOTER BAR */}
      <footer className="fixed bottom-0 left-0 w-full h-8 px-4 flex justify-between items-center z-50 bg-surface-container-lowest/50 backdrop-blur-md border-t border-white/10 font-label-sm text-label-sm cursor-default">
        <div className="text-on-surface-variant">© 2024 • College Project Portfolio</div>
        <div className="flex items-center gap-6">
          <div className="flex items-center gap-2 hover:text-primary transition-colors text-on-surface-variant">
            <span className="w-2 h-2 rounded-full bg-[#10B981] shadow-[0_0_8px_rgba(16,185,129,0.8)]" />
            System Status: {status}
          </div>
          <div className="text-on-surface-variant hover:text-primary transition-colors">v1.0.0-edu</div>
        </div>
      </footer>
    </div>
  );
}

export default App;
