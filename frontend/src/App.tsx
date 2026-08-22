import { useEffect, useMemo, useState } from 'react';
import ReactFlow, { Background, Controls, MiniMap, addEdge, reconnectEdge, useEdgesState, useNodesState } from 'reactflow';
import 'reactflow/dist/style.css';
import './styles.css';
import { ArchitectureService, AIService, ProjectService } from './services/api';
import { ResourceNode } from './components/ResourceNode';
import { DeploymentPanel } from './components/DeploymentPanel';
import { useDesignerStore } from './store/designerStore';
import { Architecture, ResourceNodeData, ValidationResult, CostEstimate, TerraformResult, AIAnalysisResult, AIRecommendationsResult, AIArchitectureProposal } from './types';

const nodeTypes = { resourceNode: ResourceNode };

type ResourceCategory = 'Compute' | 'Storage' | 'Network' | 'Security' | 'Monitoring';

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

  // Phase 2 state
  const [lastSavedId, setLastSavedId] = useState<number | null>(null);
  const [phase2Tab, setPhase2Tab] = useState<'validate'|'cost'|'terraform'|'ai'>('validate');
  const [phase2Open, setPhase2Open] = useState(false);
  const [validationResult, setValidationResult] = useState<ValidationResult | null>(null);
  const [costEstimate, setCostEstimate] = useState<CostEstimate | null>(null);
  const [terraformResult, setTerraformResult] = useState<TerraformResult | null>(null);
  const [aiAnalysis, setAiAnalysis] = useState<AIAnalysisResult | null>(null);
  const [aiRecommendations, setAiRecommendations] = useState<AIRecommendationsResult | null>(null);
  const [aiProposal, setAiProposal] = useState<AIArchitectureProposal | null>(null);
  const [aiPrompt, setAiPrompt] = useState('');
  const [phase2Loading, setPhase2Loading] = useState(false);
  const [phase2Error, setPhase2Error] = useState<string | null>(null);
  const [tfActiveFile, setTfActiveFile] = useState<keyof TerraformResult['files']>('main_tf');
  const [isDeployOpen, setIsDeployOpen] = useState(false);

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
      // Compute
      { id: 'ec2', label: 'EC2 Instance', subLabel: 'Virtual Server', type: 'compute', providerType: 'aws_instance', category: 'Compute', icon: 'dns' },
      { id: 'lambda', label: 'Lambda', subLabel: 'Serverless Function', type: 'compute', providerType: 'aws_lambda_function', category: 'Compute', icon: 'functions' },
      { id: 'asg', label: 'Auto Scaling', subLabel: 'Scale Group', type: 'scaling', providerType: 'aws_autoscaling_group', category: 'Compute', icon: 'expand' },

      // Storage
      { id: 's3', label: 'S3 Bucket', subLabel: 'Object Storage', type: 'storage', providerType: 'aws_s3_bucket', category: 'Storage', icon: 'folder' },
      { id: 'rds', label: 'RDS Database', subLabel: 'Relational Database', type: 'database', providerType: 'aws_rds_instance', category: 'Storage', icon: 'database' },

      // Network
      { id: 'vpc', label: 'VPC Network', subLabel: 'Virtual Private Cloud', type: 'network', providerType: 'aws_vpc', category: 'Network', icon: 'hub' },
      { id: 'subnet', label: 'Subnet', subLabel: 'Network Subnet', type: 'network', providerType: 'aws_subnet', category: 'Network', icon: 'grid_view' },
      { id: 'igw', label: 'Internet Gateway', subLabel: 'VPC Gateway', type: 'network', providerType: 'aws_internet_gateway', category: 'Network', icon: 'public' },
      { id: 'lb', label: 'Load Balancer', subLabel: 'App Load Balancer', type: 'load_balancer', providerType: 'aws_lb', category: 'Network', icon: 'alt_route' },

      // Security
      { id: 'sg', label: 'Security Group', subLabel: 'Firewall Rules', type: 'security', providerType: 'aws_security_group', category: 'Security', icon: 'shield' },
      { id: 'iam', label: 'IAM Role', subLabel: 'Identity & Access', type: 'identity', providerType: 'aws_iam_role', category: 'Security', icon: 'badge' },

      // Monitoring
      { id: 'cw', label: 'CloudWatch', subLabel: 'Logs & Alarms', type: 'monitoring', providerType: 'aws_cloudwatch', category: 'Monitoring', icon: 'monitoring' },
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

  const handleSave = async (): Promise<number | null> => {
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
      let result;
      try {
        result = await ArchitectureService.create(1, projectName, architecture);
      } catch (err: any) {
        // If Project 1 not found, create project 1 first and retry
        try {
          await ProjectService.create(projectName || 'Default Project', 'Auto-created project');
          result = await ArchitectureService.create(1, projectName, architecture);
        } catch {
          throw err;
        }
      }
      const savedId = result.id ?? result.record?.id ?? null;
      setLastSavedId(savedId);
      setStatus('Saved Architecture Successfully');
      const saved = await ArchitectureService.list();
      setArchitectures(saved);
      return savedId;
    } catch {
      setStatus('Saved Locally (Backend Offline)');
      return null;
    }
  };

  const ensureSavedId = async (): Promise<number | null> => {
    // Always save a fresh copy so Phase 2 actions always reflect the current canvas
    return await handleSave();
  };

  // Phase 2 actions
  const handleValidate = async () => {
    setPhase2Loading(true); setPhase2Error(null);
    try {
      const targetId = await ensureSavedId();
      if (!targetId) { setPhase2Error('Could not save architecture to backend.'); return; }
      const res = await ArchitectureService.validate(targetId);
      setValidationResult(res);
      setPhase2Tab('validate');
      setPhase2Open(true);
    } catch (e: any) { setPhase2Error(e.message); }
    finally { setPhase2Loading(false); }
  };

  const handleCost = async () => {
    setPhase2Loading(true); setPhase2Error(null);
    try {
      const targetId = await ensureSavedId();
      if (!targetId) { setPhase2Error('Could not save architecture to backend.'); return; }
      const res = await ArchitectureService.getCost(targetId);
      setCostEstimate(res);
      setPhase2Tab('cost');
      setPhase2Open(true);
    } catch (e: any) { setPhase2Error(e.message); }
    finally { setPhase2Loading(false); }
  };

  const handleGenerateTerraform = async () => {
    setPhase2Loading(true); setPhase2Error(null);
    try {
      const targetId = await ensureSavedId();
      if (!targetId) { setPhase2Error('Could not save architecture to backend.'); return; }
      const res = await ArchitectureService.generateTerraform(targetId);
      setTerraformResult(res);
      setPhase2Tab('terraform');
      setPhase2Open(true);
    } catch (e: any) { setPhase2Error(e.data?.detail?.message || e.message); }
    finally { setPhase2Loading(false); }
  };

  const handleAiAnalyze = async () => {
    setPhase2Loading(true); setPhase2Error(null);
    try {
      const targetId = await ensureSavedId();
      if (!targetId) { setPhase2Error('Could not save architecture to backend.'); return; }
      const res = await ArchitectureService.aiAnalyze(targetId);
      setAiAnalysis(res);
      setPhase2Tab('ai');
      setPhase2Open(true);
    } catch (e: any) { setPhase2Error(e.message); }
    finally { setPhase2Loading(false); }
  };

  const handleAiRecommend = async () => {
    setPhase2Loading(true); setPhase2Error(null);
    try {
      const targetId = await ensureSavedId();
      if (!targetId) { setPhase2Error('Could not save architecture to backend.'); return; }
      const res = await ArchitectureService.aiRecommendations(targetId);
      setAiRecommendations(res);
      setPhase2Tab('ai');
      setPhase2Open(true);
    } catch (e: any) { setPhase2Error(e.message); }
    finally { setPhase2Loading(false); }
  };

  const handleOpenDeploy = async () => {
    setPhase2Loading(true);
    setPhase2Error(null);
    try {
      const targetId = await ensureSavedId();
      if (!targetId) {
        setPhase2Error('Could not save architecture to backend.');
        return;
      }
      try {
        const vRes = await ArchitectureService.validate(targetId);
        setValidationResult(vRes);
      } catch {
        // Validation check failed, continue
      }
      setIsDeployOpen(true);
    } catch (e: any) {
      setPhase2Error(e.message || 'Failed to open deployment panel');
    } finally {
      setPhase2Loading(false);
    }
  };

  const handleAiGenerate = async () => {
    if (!aiPrompt.trim()) return;
    setPhase2Loading(true); setPhase2Error(null);
    try {
      const res = await AIService.generate(aiPrompt, provider, region);
      setAiProposal(res);
    } catch (e: any) { setPhase2Error(e.message); }
    finally { setPhase2Loading(false); }
  };

  const handleAcceptProposal = () => {
    if (!aiProposal?.architecture) return;
    const arch = aiProposal.architecture;
    setNodes(
      (arch.resources || []).map((resource: any) => ({
        id: resource.id,
        type: 'resourceNode',
        position: resource.position || { x: 200, y: 200 },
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
      (arch.connections || []).map((conn: any) => ({
        id: conn.id,
        source: conn.from,
        target: conn.to,
        animated: true,
      }))
    );
    if (arch.provider) setProvider(arch.provider);
    if (arch.region) setRegion(arch.region);
    setAiProposal(null);
    setStatus('AI Architecture Applied — Review and Save');
    setHistory((prev) => [{ id: String(Date.now()), title: 'AI Architecture Applied', time: 'Just now by AI' }, ...prev]);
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
            className="px-6 py-3 ml-2 rounded-lg bg-primary-container text-on-primary-container font-label-sm text-label-sm font-bold shadow-[0_0_20px_rgba(0,240,255,0.4)] hover:bg-primary transition-all active:scale-95 flex items-center gap-2"
          >
            <span className="material-symbols-outlined text-[18px]">save</span>
            Save
          </button>
          {/* Phase 3 Deploy Button */}
          <button
            onClick={handleOpenDeploy}
            className="px-6 py-3 ml-2 rounded-lg bg-gradient-to-r from-[#00F0FF] to-[#0099FF] text-black font-label-sm text-label-sm font-bold shadow-[0_0_25px_rgba(0,240,255,0.4)] hover:brightness-110 transition-all active:scale-95 flex items-center gap-2"
            title="Open Phase 3 Cloud Deployment Panel (BYOC Supported)"
          >
            <span className="material-symbols-outlined text-[18px]">rocket_launch</span>
            Deploy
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
              {(['Compute', 'Storage', 'Network', 'Security', 'Monitoring'] as ResourceCategory[]).map((cat) => (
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
                    {cat === 'Compute' ? 'memory' : cat === 'Storage' ? 'database' : cat === 'Network' ? 'hub' : cat === 'Security' ? 'shield' : 'monitoring'}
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

      {/* PHASE 2 WORKFLOW TOOLBAR */}
      <div className="fixed bottom-8 left-0 right-0 z-40 flex justify-center items-center gap-2 px-4 pointer-events-none">
        <div className="pointer-events-auto flex items-center gap-2 bg-surface-container-high/95 backdrop-blur-xl border border-white/10 rounded-2xl px-4 py-2 shadow-[0_0_40px_rgba(0,240,255,0.1)]">
          {/* Phase 2 action buttons */}
          <button
            id="btn-validate"
            onClick={() => { handleValidate(); }}
            disabled={phase2Loading}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all
              bg-[rgba(16,185,129,0.1)] border border-[rgba(16,185,129,0.2)] text-[#10B981]
              hover:bg-[rgba(16,185,129,0.2)] disabled:opacity-40 disabled:cursor-not-allowed"
            title="Run deterministic validation"
          >
            <span className="material-symbols-outlined text-[16px]">verified</span>
            Validate
          </button>
          <button
            id="btn-cost"
            onClick={() => { handleCost(); }}
            disabled={phase2Loading}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all
              bg-[rgba(255,153,0,0.1)] border border-[rgba(255,153,0,0.2)] text-[#FF9900]
              hover:bg-[rgba(255,153,0,0.2)] disabled:opacity-40 disabled:cursor-not-allowed"
            title="Estimate monthly cost"
          >
            <span className="material-symbols-outlined text-[16px]">payments</span>
            Cost
          </button>
          <button
            id="btn-terraform"
            onClick={() => { handleGenerateTerraform(); }}
            disabled={phase2Loading}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all
              bg-[rgba(139,92,246,0.1)] border border-[rgba(139,92,246,0.2)] text-[#8B5CF6]
              hover:bg-[rgba(139,92,246,0.2)] disabled:opacity-40 disabled:cursor-not-allowed"
            title="Generate Terraform"
          >
            <span className="material-symbols-outlined text-[16px]">code</span>
            Terraform
          </button>
          <div className="w-px h-5 bg-white/10" />
          <button
            id="btn-ai-analyze"
            onClick={() => { handleAiAnalyze(); }}
            disabled={phase2Loading}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all
              bg-[rgba(0,240,255,0.1)] border border-[rgba(0,240,255,0.2)] text-primary-container
              hover:bg-[rgba(0,240,255,0.2)] disabled:opacity-40 disabled:cursor-not-allowed"
            title="AI Analysis (requires Ollama)"
          >
            <span className="material-symbols-outlined text-[16px]">psychology</span>
            AI Analyze
          </button>
          <button
            id="btn-ai-panel"
            onClick={() => { setPhase2Tab('ai'); setPhase2Open(true); }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all
              bg-[rgba(0,240,255,0.05)] border border-[rgba(0,240,255,0.1)] text-on-surface-variant
              hover:text-primary-container hover:border-primary-container/30"
            title="Open AI Assistant panel"
          >
            <span className="material-symbols-outlined text-[16px]">smart_toy</span>
            AI Panel
          </button>

          <div className="w-px h-5 bg-white/10" />

          {/* Phase 3 Deploy Action */}
          <button
            id="btn-deploy"
            onClick={handleOpenDeploy}
            disabled={phase2Loading}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all
              bg-gradient-to-r from-primary-container/20 to-blue-500/20 border border-primary-container/40 text-primary-container
              hover:bg-primary-container/30 hover:shadow-[0_0_15px_rgba(0,240,255,0.3)] disabled:opacity-40 disabled:cursor-not-allowed"
            title="Deploy Architecture (Phase 3 BYOC)"
          >
            <span className="material-symbols-outlined text-[16px]">rocket_launch</span>
            Deploy
          </button>

          {phase2Loading && (
            <div className="flex items-center gap-1.5 text-xs text-primary-container animate-pulse">
              <span className="material-symbols-outlined text-[16px] animate-spin">autorenew</span>
              Working...
            </div>
          )}

          {phase2Error && (
            <div className="text-xs text-red-400 max-w-xs truncate" title={phase2Error}>
              ⚠ {phase2Error}
            </div>
          )}
        </div>
      </div>

      {/* PHASE 2 RESULTS PANEL */}
      {phase2Open && (
        <div className="fixed bottom-[4rem] left-4 right-4 z-50 bg-surface-container/95 backdrop-blur-2xl border border-white/10 rounded-2xl shadow-[0_0_60px_rgba(0,0,0,0.5)] flex flex-col" style={{ maxHeight: '50vh' }}>
          {/* Panel Header */}
          <div className="flex items-center justify-between px-5 py-3 border-b border-white/5 shrink-0">
            <div className="flex items-center gap-1">
              {(['validate', 'cost', 'terraform', 'ai'] as const).map((tab) => (
                <button
                  key={tab}
                  onClick={() => {
                    setPhase2Tab(tab);
                    if (tab === 'validate') handleValidate();
                    else if (tab === 'cost') handleCost();
                    else if (tab === 'terraform') handleGenerateTerraform();
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all capitalize ${
                    phase2Tab === tab
                      ? 'bg-primary-container/20 text-primary-container border border-primary-container/30'
                      : 'text-on-surface-variant hover:text-on-surface hover:bg-white/5'
                  }`}
                >
                  {tab === 'validate' ? '✓ Validate' : tab === 'cost' ? '$ Cost' : tab === 'terraform' ? '</> Terraform' : '🤖 AI'}
                  {tab === 'validate' && validationResult && (
                    <span className={`ml-1.5 px-1.5 py-0.5 rounded-full text-[10px] ${
                      validationResult.error_count > 0 ? 'bg-red-500/20 text-red-400' :
                      validationResult.warning_count > 0 ? 'bg-yellow-500/20 text-yellow-400' :
                      'bg-green-500/20 text-green-400'
                    }`}>
                      {validationResult.error_count > 0 ? `${validationResult.error_count}E` :
                       validationResult.warning_count > 0 ? `${validationResult.warning_count}W` : '✓'}
                    </span>
                  )}
                  {tab === 'cost' && costEstimate && (
                    <span className="ml-1.5 text-[10px] text-[#FF9900]">${costEstimate.monthly_estimate.toFixed(0)}/mo</span>
                  )}
                </button>
              ))}
            </div>
            <button
              onClick={() => setPhase2Open(false)}
              className="p-1.5 rounded-lg text-on-surface-variant hover:bg-white/5 transition-colors"
            >
              <span className="material-symbols-outlined text-[18px]">close</span>
            </button>
          </div>

          {/* Panel Content */}
          <div className="flex-1 overflow-y-auto p-5">

            {/* VALIDATE TAB */}
            {phase2Tab === 'validate' && (
              <div>
                {!validationResult ? (
                  <div className="text-center py-8">
                    <span className="material-symbols-outlined text-4xl text-on-surface-variant mb-3 block">verified</span>
                    <p className="text-on-surface-variant text-sm">Click <strong>Validate</strong> to run deterministic architecture validation.</p>
                    <button onClick={handleValidate} disabled={phase2Loading}
                      className="mt-4 px-5 py-2 rounded-xl bg-[rgba(16,185,129,0.15)] border border-[rgba(16,185,129,0.3)] text-[#10B981] text-sm font-semibold hover:bg-[rgba(16,185,129,0.25)] disabled:opacity-40 transition-all"
                    >Run Validation</button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="flex items-center gap-4 p-3 rounded-xl bg-white/3 border border-white/5">
                      <div className={`flex items-center gap-2 text-sm font-semibold ${ validationResult.valid ? 'text-[#10B981]' : 'text-red-400' }`}>
                        <span className="material-symbols-outlined text-[20px]">{validationResult.valid ? 'check_circle' : 'cancel'}</span>
                        {validationResult.valid ? 'Architecture Valid' : 'Validation Failed'}
                      </div>
                      <div className="flex gap-3 text-xs">
                        {validationResult.error_count > 0 && <span className="px-2 py-1 bg-red-500/20 text-red-400 rounded-lg">{validationResult.error_count} Error{validationResult.error_count !== 1 ? 's' : ''}</span>}
                        {validationResult.warning_count > 0 && <span className="px-2 py-1 bg-yellow-500/20 text-yellow-400 rounded-lg">{validationResult.warning_count} Warning{validationResult.warning_count !== 1 ? 's' : ''}</span>}
                        {validationResult.info_count > 0 && <span className="px-2 py-1 bg-blue-500/20 text-blue-400 rounded-lg">{validationResult.info_count} Info</span>}
                        {validationResult.findings.length === 0 && <span className="px-2 py-1 bg-green-500/20 text-green-400 rounded-lg">No findings</span>}
                      </div>
                      <div className={`ml-auto text-xs px-2 py-1 rounded-lg ${ validationResult.can_generate_terraform ? 'bg-purple-500/20 text-purple-400' : 'bg-red-500/20 text-red-400' }`}>
                        Terraform: {validationResult.can_generate_terraform ? 'Allowed' : 'Blocked'}
                      </div>
                    </div>
                    {validationResult.findings.map((finding, i) => (
                      <div key={i} className={`p-4 rounded-xl border ${
                        finding.severity === 'error' ? 'border-red-500/20 bg-red-500/5' :
                        finding.severity === 'warning' ? 'border-yellow-500/20 bg-yellow-500/5' :
                        'border-blue-500/20 bg-blue-500/5'
                      }`}>
                        <div className="flex items-center gap-2 mb-1">
                          <span className={`text-xs font-bold uppercase px-1.5 py-0.5 rounded ${
                            finding.severity === 'error' ? 'bg-red-500/20 text-red-400' :
                            finding.severity === 'warning' ? 'bg-yellow-500/20 text-yellow-400' :
                            'bg-blue-500/20 text-blue-400'
                          }`}>{finding.severity}</span>
                          <span className="text-xs text-on-surface-variant font-mono">{finding.rule_id}</span>
                          {finding.resource_name && <span className="text-xs text-on-surface-variant">— {finding.resource_name}</span>}
                        </div>
                        <div className="text-sm text-on-surface font-medium">{finding.title}</div>
                        <div className="text-xs text-on-surface-variant mt-1">{finding.description}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* COST TAB */}
            {phase2Tab === 'cost' && (
              <div>
                {!costEstimate ? (
                  <div className="text-center py-8">
                    <span className="material-symbols-outlined text-4xl text-on-surface-variant mb-3 block">payments</span>
                    <p className="text-on-surface-variant text-sm">Click <strong>Cost</strong> to estimate monthly AWS costs.</p>
                    <button onClick={handleCost} disabled={phase2Loading}
                      className="mt-4 px-5 py-2 rounded-xl bg-[rgba(255,153,0,0.15)] border border-[rgba(255,153,0,0.3)] text-[#FF9900] text-sm font-semibold hover:bg-[rgba(255,153,0,0.25)] disabled:opacity-40 transition-all"
                    >Estimate Cost</button>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between p-4 rounded-xl bg-[rgba(255,153,0,0.05)] border border-[rgba(255,153,0,0.2)]">
                      <div>
                        <div className="text-xs text-on-surface-variant mb-1">Estimated Monthly Cost ({costEstimate.region})</div>
                        <div className="text-3xl font-bold text-[#FF9900]">${costEstimate.monthly_estimate.toFixed(2)} <span className="text-sm text-on-surface-variant">{costEstimate.currency}/mo</span></div>
                      </div>
                      <div className="text-right text-xs text-on-surface-variant space-y-1">
                        {Object.entries(costEstimate.categories).map(([cat, cost]) => (
                          <div key={cat}>{cat}: <span className="text-on-surface">${(cost as number).toFixed(2)}</span></div>
                        ))}
                      </div>
                    </div>
                    <div className="text-xs text-on-surface-variant italic p-3 rounded-xl bg-white/3 border border-white/5">
                      ⚠ {costEstimate.disclaimer}
                    </div>
                    <div className="space-y-2">
                      {costEstimate.resources.map((r, i) => (
                        <div key={i} className="flex items-center justify-between p-3 rounded-xl bg-white/3 border border-white/5">
                          <div>
                            <div className="text-sm text-on-surface font-medium">{r.resource_name}</div>
                            <div className="text-xs text-on-surface-variant">{r.description}</div>
                          </div>
                          <div className="text-sm font-semibold text-[#FF9900] shrink-0 ml-4">
                            {r.monthly_cost_usd > 0 ? `$${r.monthly_cost_usd.toFixed(2)}/mo` : 'Free'}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TERRAFORM TAB */}
            {phase2Tab === 'terraform' && (
              <div>
                {!terraformResult ? (
                  <div className="text-center py-8">
                    <span className="material-symbols-outlined text-4xl text-on-surface-variant mb-3 block">code</span>
                    <p className="text-on-surface-variant text-sm">Click <strong>Terraform</strong> to generate Infrastructure-as-Code.</p>
                    <button onClick={handleGenerateTerraform} disabled={phase2Loading}
                      className="mt-4 px-5 py-2 rounded-xl bg-[rgba(139,92,246,0.15)] border border-[rgba(139,92,246,0.3)] text-[#8B5CF6] text-sm font-semibold hover:bg-[rgba(139,92,246,0.25)] disabled:opacity-40 transition-all"
                    >Generate Terraform</button>
                  </div>
                ) : terraformResult.error ? (
                  <div className="p-4 rounded-xl bg-red-500/5 border border-red-500/20 text-red-400 text-sm">{terraformResult.error}</div>
                ) : (
                  <div className="space-y-3">
                    {/* Status bar */}
                    <div className="flex items-center gap-3 flex-wrap">
                      {terraformResult.terraform_available ? (
                        <span className="text-xs px-2 py-1 rounded-lg bg-green-500/20 text-green-400">terraform CLI available</span>
                      ) : (
                        <span className="text-xs px-2 py-1 rounded-lg bg-yellow-500/20 text-yellow-400">terraform CLI not found — fmt/validate skipped</span>
                      )}
                      {terraformResult.formatted && <span className="text-xs px-2 py-1 rounded-lg bg-blue-500/20 text-blue-400">✓ Formatted</span>}
                      {terraformResult.validated && <span className="text-xs px-2 py-1 rounded-lg bg-green-500/20 text-green-400">✓ Validated</span>}
                      <button
                        onClick={handleGenerateTerraform}
                        disabled={phase2Loading}
                        className="ml-auto flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-on-surface-variant text-xs transition-all disabled:opacity-40"
                        title="Re-generate and format with latest Terraform CLI"
                      >
                        <span className="material-symbols-outlined text-[14px]">refresh</span>
                        Refresh
                      </button>
                    </div>
                    {/* File selector */}
                    <div className="flex gap-1 flex-wrap">
                      {(Object.keys(terraformResult.files) as Array<keyof TerraformResult['files']>).map((fname) => (
                        <button key={fname} onClick={() => setTfActiveFile(fname)}
                          className={`px-2.5 py-1 rounded-lg text-xs font-mono transition-all ${
                            tfActiveFile === fname ? 'bg-primary-container/20 text-primary-container border border-primary-container/30' : 'text-on-surface-variant hover:bg-white/5 border border-transparent'
                          }`}
                        >{fname.replace('_', '.')}</button>
                      ))}
                    </div>
                    {/* Code viewer */}
                    <div className="relative">
                      <pre className="bg-[rgba(0,0,0,0.4)] border border-white/10 rounded-xl p-4 text-xs font-mono text-[#a8ff78] overflow-auto" style={{ maxHeight: '200px' }}>
                        {terraformResult.files[tfActiveFile] || '# (empty)'}
                      </pre>
                      <button
                        onClick={() => navigator.clipboard.writeText(terraformResult.files[tfActiveFile] || '')}
                        className="absolute top-2 right-2 px-2 py-1 rounded-lg bg-white/10 text-xs text-on-surface-variant hover:bg-white/20 transition-all"
                        title="Copy to clipboard"
                      >
                        <span className="material-symbols-outlined text-[14px]">content_copy</span>
                      </button>
                    </div>
                    {/* Download all */}
                    <button
                      onClick={() => {
                        const all = Object.entries(terraformResult.files).map(([k, v]) => `# === ${k.replace('_','.')} ===\n${v}`).join('\n\n');
                        const blob = new Blob([all], { type: 'text/plain' });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement('a'); a.href = url; a.download = 'terraform.tf'; a.click();
                        URL.revokeObjectURL(url);
                      }}
                      className="flex items-center gap-2 px-4 py-2 rounded-xl bg-[rgba(139,92,246,0.15)] border border-[rgba(139,92,246,0.3)] text-[#8B5CF6] text-xs font-semibold hover:bg-[rgba(139,92,246,0.25)] transition-all"
                    >
                      <span className="material-symbols-outlined text-[16px]">download</span>
                      Download All Terraform Files
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* AI TAB */}
            {phase2Tab === 'ai' && (
              <div className="space-y-4">
                {/* AI Generate from natural language */}
                <div className="p-4 rounded-xl bg-white/3 border border-white/5">
                  <div className="text-xs text-on-surface-variant uppercase tracking-wider mb-3">Natural Language → Architecture (requires Ollama)</div>
                  <div className="flex gap-2">
                    <input
                      value={aiPrompt}
                      onChange={(e) => setAiPrompt(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && handleAiGenerate()}
                      placeholder='e.g. "Create a web app with load balancer, two EC2 instances, and a private RDS database"'
                      className="flex-1 bg-[rgba(255,255,255,0.03)] border border-[rgba(255,255,255,0.08)] rounded-xl px-4 py-2.5 text-sm text-on-surface focus:border-primary-container focus:outline-none placeholder:text-neutral-600"
                    />
                    <button onClick={handleAiGenerate} disabled={phase2Loading || !aiPrompt.trim()}
                      className="px-4 py-2 rounded-xl bg-primary-container/20 border border-primary-container/30 text-primary-container text-sm font-semibold hover:bg-primary-container/30 disabled:opacity-40 transition-all shrink-0"
                    >
                      <span className="material-symbols-outlined text-[18px]">auto_fix_high</span>
                    </button>
                  </div>
                </div>

                {/* AI Proposal awaiting acceptance */}
                {aiProposal && (
                  <div className="p-4 rounded-xl border border-primary-container/30 bg-primary-container/5">
                    <div className="text-xs text-primary-container font-semibold uppercase tracking-wider mb-2">AI Architecture Proposal — Review Before Applying</div>
                    <div className="text-sm text-on-surface mb-3">{aiProposal.explanation}</div>
                    <div className="text-xs text-on-surface-variant mb-2">
                      Resources: {aiProposal.architecture.resources?.length ?? 0} • Connections: {aiProposal.architecture.connections?.length ?? 0} • Model: {aiProposal.model_used}
                    </div>
                    {aiProposal.warnings.length > 0 && (
                      <div className="space-y-1 mb-3">
                        {aiProposal.warnings.map((w, i) => (
                          <div key={i} className="text-xs text-yellow-400">⚠ {w}</div>
                        ))}
                      </div>
                    )}
                    <div className="flex gap-2">
                      <button onClick={handleAcceptProposal}
                        className="px-4 py-2 rounded-xl bg-[rgba(16,185,129,0.2)] border border-[rgba(16,185,129,0.3)] text-[#10B981] text-sm font-semibold hover:bg-[rgba(16,185,129,0.3)] transition-all"
                      >✓ Accept & Apply to Canvas</button>
                      <button onClick={() => setAiProposal(null)}
                        className="px-4 py-2 rounded-xl bg-white/5 border border-white/10 text-on-surface-variant text-sm hover:bg-white/10 transition-all"
                      >✕ Discard</button>
                    </div>
                  </div>
                )}

                {/* AI Analysis */}
                {aiAnalysis && (
                  <div className="space-y-2">
                    <div className="text-xs text-on-surface-variant uppercase tracking-wider">AI Analysis — {aiAnalysis.model_used}</div>
                    {aiAnalysis.summary && <div className="text-sm text-on-surface p-3 rounded-xl bg-white/3 border border-white/5">{aiAnalysis.summary}</div>}
                    {aiAnalysis.analysis_areas.map((area, i) => (
                      <div key={i} className={`p-3 rounded-xl border ${
                        area.severity === 'high' ? 'border-red-500/20 bg-red-500/5' :
                        area.severity === 'medium' ? 'border-yellow-500/20 bg-yellow-500/5' :
                        'border-blue-500/20 bg-blue-500/5'
                      }`}>
                        <div className="flex items-center gap-2 mb-1">
                          <span className={`text-xs font-bold uppercase px-1.5 py-0.5 rounded ${
                            area.severity === 'high' ? 'bg-red-500/20 text-red-400' :
                            area.severity === 'medium' ? 'bg-yellow-500/20 text-yellow-400' :
                            'bg-blue-500/20 text-blue-400'
                          }`}>{area.severity}</span>
                          <span className="text-xs text-on-surface-variant capitalize">{area.area.replace('_', ' ')}</span>
                        </div>
                        <div className="text-sm text-on-surface">{area.finding}</div>
                        <div className="text-xs text-primary-container mt-1">💡 {area.suggestion}</div>
                      </div>
                    ))}
                  </div>
                )}

                {/* AI Recommendations */}
                {aiRecommendations && (
                  <div className="space-y-2">
                    <div className="text-xs text-on-surface-variant uppercase tracking-wider">AI Recommendations — {aiRecommendations.model_used}</div>
                    {aiRecommendations.summary && <div className="text-sm text-on-surface p-3 rounded-xl bg-white/3 border border-white/5">{aiRecommendations.summary}</div>}
                    {aiRecommendations.recommendations.map((rec, i) => (
                      <div key={i} className={`p-3 rounded-xl border ${
                        rec.priority === 'high' ? 'border-red-500/20 bg-red-500/5' :
                        rec.priority === 'medium' ? 'border-yellow-500/20 bg-yellow-500/5' :
                        'border-white/5 bg-white/2'
                      }`}>
                        <div className="flex items-center gap-2 mb-1">
                          <span className={`text-xs font-bold uppercase px-1.5 py-0.5 rounded ${
                            rec.priority === 'high' ? 'bg-red-500/20 text-red-400' :
                            rec.priority === 'medium' ? 'bg-yellow-500/20 text-yellow-400' :
                            'bg-white/10 text-on-surface-variant'
                          }`}>{rec.priority}</span>
                          {rec.rule_id && <span className="text-xs text-on-surface-variant font-mono">{rec.rule_id}</span>}
                        </div>
                        <div className="text-sm text-on-surface font-medium">{rec.title}</div>
                        <div className="text-xs text-on-surface-variant mt-1">{rec.description}</div>
                      </div>
                    ))}
                  </div>
                )}

                {/* AI action buttons */}
                <div className="flex gap-2 flex-wrap">
                  <button onClick={handleAiAnalyze} disabled={phase2Loading}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-primary-container/10 border border-primary-container/20 text-primary-container text-xs font-semibold hover:bg-primary-container/20 disabled:opacity-40 transition-all"
                  >
                    <span className="material-symbols-outlined text-[14px]">psychology</span>
                    Run AI Analysis
                  </button>
                  <button onClick={handleAiRecommend} disabled={phase2Loading}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 border border-white/10 text-on-surface-variant text-xs font-semibold hover:bg-white/10 disabled:opacity-40 transition-all"
                  >
                    <span className="material-symbols-outlined text-[14px]">lightbulb</span>
                    Get Recommendations
                  </button>
                </div>

                {!aiAnalysis && !aiRecommendations && !aiProposal && (
                  <div className="text-center py-6 text-on-surface-variant text-sm">
                    <span className="material-symbols-outlined text-3xl block mb-2">smart_toy</span>
                    <p>AI features require <strong>Ollama</strong> running locally with <code className="text-primary-container">qwen3:4b</code> or <code className="text-primary-container">qwen3:14b</code>.</p>
                    <p className="mt-1 text-xs">Non-AI features (Validate, Cost, Terraform) work without Ollama.</p>
                  </div>
                )}
              </div>
            )}

          </div>
        </div>
      )}

      {/* PHASE 3 DEPLOYMENT PANEL MODAL */}
      {isDeployOpen && (
        <DeploymentPanel
          architectureId={lastSavedId ?? 1}
          architectureName={projectName || 'Cloud Architecture'}
          isValid={!validationResult || validationResult.error_count === 0}
          onClose={() => setIsDeployOpen(false)}
        />
      )}

      {/* SHARED COMPONENT: Footer */}
      <footer className="fixed bottom-0 left-0 w-full h-8 px-4 flex justify-between items-center z-50 bg-surface-container-lowest/50 backdrop-blur-md border-t border-white/10 font-label-sm text-label-sm cursor-default">
        <div className="text-on-surface-variant">© 2024 • Cloud Vizual — Phase 3 (Deploy Engine)</div>
        <div className="flex items-center gap-6">
          <div className="flex items-center gap-2 hover:text-primary-container transition-colors text-on-surface-variant">
            <span className="w-2 h-2 rounded-full bg-[#10B981] shadow-[0_0_8px_rgba(16,185,129,0.8)]" />
            System Status: {status}
          </div>
          <div className="text-on-surface-variant hover:text-primary-container transition-colors">v3.0.0-deploy</div>
        </div>
      </footer>
    </div>
  );
}

export default App;
