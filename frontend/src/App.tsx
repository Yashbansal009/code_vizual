import { useCallback, useEffect, useRef, useMemo, useState } from 'react';
import ReactFlow, { Background, Controls, MiniMap, addEdge, reconnectEdge, useEdgesState, useNodesState, ReactFlowInstance } from 'reactflow';
import 'reactflow/dist/style.css';
import './styles.css';
import { ArchitectureService, AIService, ProjectService } from './services/api';
import { ResourceNode } from './components/ResourceNode';
import { DeploymentPanel } from './components/DeploymentPanel';
import { useDesignerStore } from './store/designerStore';
import { Architecture, ResourceNodeData, ValidationResult, CostEstimate, TerraformResult, AIAnalysisResult, AIRecommendationsResult, AIArchitectureProposal } from './types';

const getNodeIcon = (type: string, providerType?: string) => {
  switch (providerType) {
    case 'aws_lambda_function': return 'functions';
    case 'aws_autoscaling_group': return 'expand';
    case 'aws_s3_bucket': return 'folder';
    case 'aws_rds_instance': return 'database';
    case 'aws_vpc': return 'hub';
    case 'aws_subnet': return 'grid_view';
    case 'aws_internet_gateway': return 'public';
    case 'aws_lb': return 'alt_route';
    case 'aws_security_group': return 'shield';
    case 'aws_iam_role': return 'badge';
    case 'aws_cloudwatch': return 'monitoring';
    default:
      break;
  }
  switch (type) {
    case 'compute': return 'dns';
    case 'database': return 'database';
    case 'storage': return 'folder';
    case 'network': return 'hub';
    case 'security': return 'shield';
    case 'load_balancer': return 'alt_route';
    case 'identity': return 'badge';
    case 'monitoring': return 'monitoring';
    case 'scaling': return 'expand';
    default: return 'cloud';
  }
};

const getDefaultProperties = (providerType: string): Record<string, any> => {
  switch (providerType) {
    case 'aws_instance':
      return { instance_type: 't3.micro', ami: 'ami-0c55b159cbfafe1f0' };
    case 'aws_lambda_function':
      return { runtime: 'python3.12', handler: 'lambda_function.lambda_handler', memory_size: 128 };
    case 'aws_autoscaling_group':
      return { instance_type: 't3.micro', min_size: 1, max_size: 3, desired_capacity: 2 };
    case 'aws_s3_bucket':
      return { versioning: 'Enabled', encryption: 'AES256' };
    case 'aws_rds_instance':
      return { engine: 'postgres', instance_class: 'db.t3.micro', allocated_storage: 20, engine_version: '16' };
    case 'aws_vpc':
      return { cidr_block: '10.0.0.0/16', enable_dns: true };
    case 'aws_subnet':
      return { cidr_block: '10.0.1.0/24', availability_zone: 'ap-south-1a' };
    case 'aws_internet_gateway':
      return { attached_vpc: 'vpc-main' };
    case 'aws_lb':
      return { load_balancer_type: 'application', port: 80, scheme: 'internet-facing' };
    case 'aws_security_group':
      return { inbound_ports: '80, 443', protocol: 'tcp', cidr_blocks: '0.0.0.0/0' };
    case 'aws_iam_role':
      return { service: 'ec2.amazonaws.com', role_policy: 'AmazonEC2ReadOnlyAccess' };
    case 'aws_cloudwatch':
      return { metric: 'CPUUtilization', threshold: 80, retention_in_days: 30 };
    default:
      return {};
  }
};

const nodeTypes = { resourceNode: ResourceNode };

type ResourceCategory = 'Compute' | 'Database' | 'Network' | 'Storage' | 'Security' | 'Monitoring';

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
  const { provider, region, setProvider, setRegion } = useDesignerStore();
  const [leftWidth, setLeftWidth] = useState(280);
  const [rightWidth, setRightWidth] = useState(300);
  const [isLeftCollapsed, setIsLeftCollapsed] = useState(false);
  const [isRightCollapsed, setIsRightCollapsed] = useState(false);
  const [isResizingLeft, setIsResizingLeft] = useState(false);
  const [isResizingRight, setIsResizingRight] = useState(false);
  const [showMiniMap, setShowMiniMap] = useState(true);
  const [resourceSearch, setResourceSearch] = useState('');
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [isEditingTabName, setIsEditingTabName] = useState(false);
  const [tabNameDraft, setTabNameDraft] = useState('');
  const tabNameInputRef = useRef<HTMLInputElement>(null);

  // Undo/Redo stacks — each entry is a snapshot of {nodes, edges}
  const undoStack = useRef<Array<{ nodes: any[]; edges: any[] }>>([]);
  const redoStack = useRef<Array<{ nodes: any[]; edges: any[] }>>([]);

  const pushSnapshot = useCallback((currentNodes: any[], currentEdges: any[]) => {
    undoStack.current.push({ nodes: currentNodes, edges: currentEdges });
    if (undoStack.current.length > 50) undoStack.current.shift();
    redoStack.current = [];
  }, []);

  const [drawerHeight, setDrawerHeight] = useState(380);
  const [isResizingDrawer, setIsResizingDrawer] = useState(false);
  const [isDrawerMaximized, setIsDrawerMaximized] = useState(false);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (isResizingLeft) {
        const newWidth = Math.min(Math.max(e.clientX, 220), 500);
        setLeftWidth(newWidth);
      } else if (isResizingRight) {
        const newWidth = Math.min(Math.max(window.innerWidth - e.clientX, 220), 500);
        setRightWidth(newWidth);
      } else if (isResizingDrawer) {
        const newHeight = Math.min(Math.max(window.innerHeight - e.clientY, 200), window.innerHeight - 80);
        setDrawerHeight(newHeight);
      }
    };

    const handleMouseUp = () => {
      setIsResizingLeft(false);
      setIsResizingRight(false);
      setIsResizingDrawer(false);
    };

    if (isResizingLeft || isResizingRight || isResizingDrawer) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    }
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isResizingLeft, isResizingRight, isResizingDrawer]);

  const [nodes, setNodes, onNodesChange] = useNodesState([
    {
      id: 'igw-1',
      type: 'resourceNode',
      position: { x: 120, y: 180 },
      data: {
        label: 'internet-gateway',
        type: 'network',
        providerType: 'aws_internet_gateway',
        properties: { attached_vpc: 'vpc-main' },
        onDelete: () => setNodes((current) => current.filter((n) => n.id !== 'igw-1')),
      } as ResourceNodeData,
    },
    {
      id: 'ec2-1',
      type: 'resourceNode',
      position: { x: 460, y: 200 },
      data: {
        label: 'web-server',
        type: 'compute',
        providerType: 'aws_instance',
        properties: { instance_type: 't3.medium', ami: 'ami-0c55b159cbfafe1f0' },
        onDelete: () => setNodes((current) => current.filter((n) => n.id !== 'ec2-1')),
      } as ResourceNodeData,
    },
  ]);

  const [edges, setEdges, onEdgesChange] = useEdgesState([
    { id: 'e1-2', source: 'igw-1', target: 'ec2-1', animated: true },
  ]);

  const [projectName, setProjectName] = useState('web-server-01');
  const [status, setStatus] = useState('Operational');
  const [architectures, setArchitectures] = useState<any[]>([]);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>('ec2-1');
  const [activeTab, setActiveTab] = useState<ResourceCategory>('Compute');
  const reactFlowWrapper = useRef<HTMLDivElement>(null);
  const [reactFlowInstance, setReactFlowInstance] = useState<ReactFlowInstance | null>(null);

  // Phase 2 state
  const [lastSavedId, setLastSavedId] = useState<number | null>(null);
  const [isNewArchModalOpen, setIsNewArchModalOpen] = useState(false);
  const [newArchName, setNewArchName] = useState('');
  const [newArchTemplate, setNewArchTemplate] = useState<'blank' | 'basic' | '3tier'>('blank');
  const [phase2Tab, setPhase2Tab] = useState<'validate'|'cost'|'terraform'|'ai'|null>(null);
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

  useEffect(() => {
    ArchitectureService.list()
      .then(setArchitectures)
      .catch(() => setStatus('Backend Offline'));
  }, []);

  const resourceOptions = useMemo<ResourceOption[]>(
    () => [
      // Compute
      { id: 'ec2', label: 'EC2 Instance', subLabel: 'aws_instance', type: 'compute', providerType: 'aws_instance', category: 'Compute', icon: 'memory' },
      { id: 'lambda', label: 'Lambda Function', subLabel: 'aws_lambda_function', type: 'compute', providerType: 'aws_lambda_function', category: 'Compute', icon: 'functions' },
      { id: 'asg', label: 'Auto Scaling', subLabel: 'aws_autoscaling_group', type: 'scaling', providerType: 'aws_autoscaling_group', category: 'Compute', icon: 'expand' },

      // Database
      { id: 'rds', label: 'RDS Database', subLabel: 'aws_db_instance', type: 'database', providerType: 'aws_rds_instance', category: 'Database', icon: 'storage' },

      // Storage
      { id: 's3', label: 'S3 Bucket', subLabel: 'aws_s3_bucket', type: 'storage', providerType: 'aws_s3_bucket', category: 'Storage', icon: 'folder' },

      // Network
      { id: 'vpc', label: 'VPC', subLabel: 'aws_vpc', type: 'network', providerType: 'aws_vpc', category: 'Network', icon: 'hub' },
      { id: 'subnet', label: 'Subnet', subLabel: 'aws_subnet', type: 'network', providerType: 'aws_subnet', category: 'Network', icon: 'grid_view' },
      { id: 'igw', label: 'Internet Gateway', subLabel: 'aws_internet_gateway', type: 'network', providerType: 'aws_internet_gateway', category: 'Network', icon: 'public' },
      { id: 'lb', label: 'Load Balancer', subLabel: 'aws_lb', type: 'load_balancer', providerType: 'aws_lb', category: 'Network', icon: 'alt_route' },

      // Security
      { id: 'sg', label: 'Security Group', subLabel: 'aws_security_group', type: 'security', providerType: 'aws_security_group', category: 'Security', icon: 'shield' },
      { id: 'iam', label: 'IAM Role', subLabel: 'aws_iam_role', type: 'identity', providerType: 'aws_iam_role', category: 'Security', icon: 'badge' },

      // Monitoring
      { id: 'cw', label: 'CloudWatch', subLabel: 'aws_cloudwatch', type: 'monitoring', providerType: 'aws_cloudwatch', category: 'Monitoring', icon: 'monitoring' },
    ],
    []
  );

  const activeResources = useMemo(
    () => resourceOptions.filter((item) => item.category === activeTab),
    [resourceOptions, activeTab]
  );

  const onDragStart = (event: React.DragEvent, resource: ResourceOption) => {
    event.dataTransfer.setData('application/reactflow', JSON.stringify(resource));
    event.dataTransfer.effectAllowed = 'move';
  };

  const onDragOver = useCallback((event: React.DragEvent) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
  }, []);

  const onDrop = useCallback(
    (event: React.DragEvent) => {
      event.preventDefault();

      const rawData = event.dataTransfer.getData('application/reactflow');
      if (!rawData) return;

      try {
        const resource: ResourceOption = JSON.parse(rawData);
        const reactFlowBounds = reactFlowWrapper.current?.getBoundingClientRect();

        let position = { x: 250, y: 150 };
        if (reactFlowInstance && reactFlowBounds) {
          position = reactFlowInstance.project({
            x: event.clientX - reactFlowBounds.left,
            y: event.clientY - reactFlowBounds.top,
          });
        } else if (reactFlowBounds) {
          position = {
            x: Math.max(20, event.clientX - reactFlowBounds.left - 100),
            y: Math.max(20, event.clientY - reactFlowBounds.top - 40),
          };
        }

        pushSnapshot(nodes, edges);
        const newNodeId = `${resource.id}-${Date.now()}`;
        const newNode = {
          id: newNodeId,
          type: 'resourceNode',
          position,
          data: {
            label: resource.label.toLowerCase().replace(/\s+/g, '-'),
            type: resource.type,
            providerType: resource.providerType,
            properties: getDefaultProperties(resource.providerType),
            onDelete: () => {
              pushSnapshot(nodes, edges);
              setNodes((current) => current.filter((node) => node.id !== newNodeId));
            },
          } as ResourceNodeData,
        };

        setNodes((current) => [...current, newNode]);
        setSelectedNodeId(newNodeId);
        setStatus(`Added ${resource.label}`);
      } catch (err) {
        console.error('Error handling drop on canvas:', err);
      }
    },
    [reactFlowInstance, nodes, edges, pushSnapshot]
  );

  const addResource = (resource: ResourceOption) => {
    pushSnapshot(nodes, edges);
    const newNodeId = `${resource.id}-${Date.now()}`;
    const newNode = {
      id: newNodeId,
      type: 'resourceNode',
      position: { x: 250 + (nodes.length % 5) * 45, y: 150 + (nodes.length % 5) * 35 },
      data: {
        label: resource.label.toLowerCase().replace(/\s+/g, '-'),
        type: resource.type,
        providerType: resource.providerType,
        properties: getDefaultProperties(resource.providerType),
        onDelete: () => {
          pushSnapshot(nodes, edges);
          setNodes((current) => current.filter((node) => node.id !== newNodeId));
        },
      } as ResourceNodeData,
    };
    setNodes((current) => [...current, newNode]);
    setSelectedNodeId(newNodeId);
    setStatus(`Added ${resource.label}`);
  };

  const handleUndo = useCallback(() => {
    if (undoStack.current.length === 0) return;
    const prev = undoStack.current.pop()!;
    redoStack.current.push({ nodes, edges });
    setNodes(prev.nodes);
    setEdges(prev.edges);
    setSelectedNodeId(null);
    setStatus('Undo');
  }, [nodes, edges]);

  const handleRedo = useCallback(() => {
    if (redoStack.current.length === 0) return;
    const next = redoStack.current.pop()!;
    undoStack.current.push({ nodes, edges });
    setNodes(next.nodes);
    setEdges(next.edges);
    setSelectedNodeId(null);
    setStatus('Redo');
  }, [nodes, edges]);

  const buildCurrentArchitecture = (): Architecture => {
    const uniqueNodes = Array.from(new Map(nodes.map((n) => [n.id, n])).values());
    const uniqueEdges = Array.from(new Map(edges.map((e) => [e.id, e])).values());
    return {
      version: '1.0',
      provider,
      region,
      resources: uniqueNodes.map((node) => ({
        id: node.id,
        type: node.data.type,
        provider_type: node.data.providerType,
        name: node.data.label,
        properties: node.data.properties ?? {},
        position: node.position,
      })),
      connections: uniqueEdges.map((edge) => ({
        id: edge.id,
        from: edge.source,
        to: edge.target,
        relationship: 'contains',
      })),
    };
  };

  const handleSave = async (): Promise<number | null> => {
    const architecture = buildCurrentArchitecture();

    try {
      let result;
      if (lastSavedId) {
        // Update existing architecture instead of creating a duplicate
        await ArchitectureService.update(lastSavedId, projectName, architecture);
        setStatus('Saved Successfully');
        const saved = await ArchitectureService.list();
        setArchitectures(saved);
        return lastSavedId;
      }

      try {
        result = await ArchitectureService.create(1, projectName, architecture);
      } catch (err: any) {
        try {
          await ProjectService.create(projectName || 'Default Project', 'Auto-created project');
          result = await ArchitectureService.create(1, projectName, architecture);
        } catch {
          throw err;
        }
      }
      const savedId = result.id ?? result.record?.id ?? null;
      setLastSavedId(savedId);
      setStatus('Saved Successfully');
      const saved = await ArchitectureService.list();
      setArchitectures(saved);
      return savedId;
    } catch {
      setStatus('Saved Locally (Backend Offline)');
      return null;
    }
  };

  const ensureSavedId = async (): Promise<number | null> => {
    return await handleSave();
  };

  const [realtimeValidation, setRealtimeValidation] = useState(true);

  // Real-time automatic background validation on canvas changes
  useEffect(() => {
    if (!realtimeValidation || nodes.length === 0) return;
    const timer = setTimeout(async () => {
      try {
        const arch = buildCurrentArchitecture();
        const res = await ArchitectureService.validate(arch);
        setValidationResult(res);
      } catch {
        // Silently skip if backend is offline
      }
    }, 600);
    return () => clearTimeout(timer);
  }, [nodes, edges, provider, region, realtimeValidation]);

  const handleValidate = async () => {
    setPhase2Loading(true); setPhase2Error(null);
    try {
      const architecture = buildCurrentArchitecture();
      const res = await ArchitectureService.validate(architecture);
      setValidationResult(res);
      setPhase2Tab('validate');
      setPhase2Open(true);
    } catch (e: any) { setPhase2Error(e.message); }
    finally { setPhase2Loading(false); }
  };

  const handleCost = async () => {
    setPhase2Loading(true); setPhase2Error(null);
    try {
      const architecture = buildCurrentArchitecture();
      const res = await ArchitectureService.getCost(architecture);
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
        // continue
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
    setStatus('AI Architecture Applied');
  };

  const handleNewArchitecture = () => {
    setNewArchName('');
    setNewArchTemplate('blank');
    setIsNewArchModalOpen(true);
  };

  const handleCreateNewArchitecture = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const name = newArchName.trim() || 'New Cloud Architecture';
    let initialNodes: any[] = [];
    let initialEdges: any[] = [];

    if (newArchTemplate === 'basic') {
      initialNodes = [
        {
          id: 'igw-1',
          type: 'resourceNode',
          position: { x: 120, y: 180 },
          data: {
            label: 'internet-gateway',
            type: 'network',
            providerType: 'aws_internet_gateway',
            properties: { attached_vpc: 'vpc-main' },
            onDelete: () => setNodes((current) => current.filter((n) => n.id !== 'igw-1')),
          } as ResourceNodeData,
        },
        {
          id: 'ec2-1',
          type: 'resourceNode',
          position: { x: 460, y: 200 },
          data: {
            label: 'web-server',
            type: 'compute',
            providerType: 'aws_instance',
            properties: { instance_type: 't3.medium', ami: 'ami-0c55b159cbfafe1f0' },
            onDelete: () => setNodes((current) => current.filter((n) => n.id !== 'ec2-1')),
          } as ResourceNodeData,
        },
      ];
      initialEdges = [{ id: 'e1-2', source: 'igw-1', target: 'ec2-1', animated: true }];
    } else if (newArchTemplate === '3tier') {
      initialNodes = [
        {
          id: 'lb-1',
          type: 'resourceNode',
          position: { x: 100, y: 180 },
          data: {
            label: 'app-load-balancer',
            type: 'load_balancer',
            providerType: 'aws_lb',
            properties: { load_balancer_type: 'application', port: 80 },
            onDelete: () => setNodes((current) => current.filter((n) => n.id !== 'lb-1')),
          } as ResourceNodeData,
        },
        {
          id: 'ec2-1',
          type: 'resourceNode',
          position: { x: 420, y: 140 },
          data: {
            label: 'app-server-01',
            type: 'compute',
            providerType: 'aws_instance',
            properties: { instance_type: 't3.medium' },
            onDelete: () => setNodes((current) => current.filter((n) => n.id !== 'ec2-1')),
          } as ResourceNodeData,
        },
        {
          id: 'rds-1',
          type: 'resourceNode',
          position: { x: 750, y: 200 },
          data: {
            label: 'prod-db-cluster',
            type: 'database',
            providerType: 'aws_rds_instance',
            properties: { engine: 'postgres', instance_class: 'db.t3.micro', allocated_storage: 20 },
            onDelete: () => setNodes((current) => current.filter((n) => n.id !== 'rds-1')),
          } as ResourceNodeData,
        },
      ];
      initialEdges = [
        { id: 'e1', source: 'lb-1', target: 'ec2-1', animated: true },
        { id: 'e2', source: 'ec2-1', target: 'rds-1', animated: true },
      ];
    }

    setNodes(initialNodes);
    setEdges(initialEdges);
    undoStack.current = [];
    redoStack.current = [];
    setSelectedNodeId(initialNodes.length > 0 ? initialNodes[0].id : null);
    setProjectName(name);
    setLastSavedId(null);
    setIsNewArchModalOpen(false);
    setStatus(`Created: ${name}`);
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
      setLastSavedId(id);
      undoStack.current = [];
      redoStack.current = [];
      setStatus(`Loaded: ${result.name}`);
    } catch {
      setStatus('Failed to load project');
    }
  };

  const handleDeleteArchitecture = async (id: number, name: string) => {
    if (!window.confirm(`Are you sure you want to delete "${name}"?`)) {
      return;
    }
    try {
      await ArchitectureService.delete(id);
      setArchitectures((current) => current.filter((entry) => entry.id !== id));
      if (lastSavedId === id) {
        setLastSavedId(null);
        setNodes([]);
        setEdges([]);
        setSelectedNodeId(null);
        setProjectName('new-project');
      }
      setStatus(`Deleted: ${name}`);
    } catch {
      setStatus('Failed to delete architecture');
    }
  };

  const handleClearActiveArchitecture = () => {
    if (nodes.length > 0) {
      if (!window.confirm('Are you sure you want to clear this architecture from canvas?')) {
        return;
      }
    }
    pushSnapshot(nodes, edges);
    setNodes([]);
    setEdges([]);
    setSelectedNodeId(null);
    setLastSavedId(null);
    setProjectName('new-project');
    setStatus('Architecture cleared');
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

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !e.shiftKey) { e.preventDefault(); handleUndo(); }
      if ((e.ctrlKey || e.metaKey) && (e.key === 'y' || (e.shiftKey && e.key === 'z'))) { e.preventDefault(); handleRedo(); }
      if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); handleSave(); }
      if (e.key === '?') setShowShortcuts((s) => !s);
      if (e.key === 'Escape') { setShowShortcuts(false); setIsEditingTabName(false); setPhase2Open(false); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleUndo, handleRedo]);

  return (
    <div className="bg-canvas text-on-surface font-body-md h-screen w-screen overflow-hidden flex flex-col antialiased selection:bg-primary/30 relative">
      <div className="ambient-glow" />
      {(isResizingLeft || isResizingRight) && (
        <div className="fixed inset-0 z-50 cursor-col-resize select-none" />
      )}
      {isResizingDrawer && (
        <div className="fixed inset-0 z-50 cursor-row-resize select-none" />
      )}

      {/* TOP APP BAR HEADER (Height: 56px) */}
      <header className="bg-sidebar border-b border-subtle h-[56px] flex justify-between items-center w-full px-gutter z-50 shrink-0">
        <div className="flex items-center h-full gap-4">
          <div className="flex items-center gap-2.5">
            <span className="font-headline-md text-primary tracking-tight flex items-center gap-2">
              <span className="material-symbols-outlined text-[20px] text-primary" style={{ fontVariationSettings: "'FILL' 1" }}>cloud</span>
              Cloud Vizual
            </span>
          </div>

          <div className="h-4 w-px bg-subtle mx-1" />

          {/* Provider / Region pills */}
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5 bg-surface-container-low hover:bg-surface-container border border-subtle px-2.5 py-1 rounded-md text-xs text-on-surface transition-colors">
              <span className="w-2 h-2 rounded-full bg-warning-amber" />
              <select
                value={provider}
                onChange={(e) => setProvider(e.target.value)}
                className="bg-transparent border-none text-on-surface text-xs focus:outline-none cursor-pointer p-0 pr-1"
              >
                <option value="aws" className="bg-sidebar">AWS</option>
              </select>
            </div>
            <div className="flex items-center gap-1.5 bg-surface-container-low hover:bg-surface-container border border-subtle px-2.5 py-1 rounded-md text-xs text-on-surface transition-colors">
              <span className="material-symbols-outlined text-[14px] text-on-surface-variant">public</span>
              <select
                value={region}
                onChange={(e) => setRegion(e.target.value)}
                className="bg-transparent border-none text-on-surface text-xs focus:outline-none cursor-pointer p-0 pr-1"
              >
                <option value="ap-south-1" className="bg-sidebar">ap-south-1</option>
                <option value="us-east-1" className="bg-sidebar">us-east-1</option>
                <option value="eu-west-1" className="bg-sidebar">eu-west-1</option>
              </select>
            </div>
          </div>

          {/* Architecture Workspace Tabs */}
          <nav className="hidden lg:flex h-full ml-2 items-center gap-1">
            {/* Active / Unsaved Tab */}
            {(!lastSavedId || !architectures.some((a) => a.id === lastSavedId)) && (
              <div className="group flex items-center gap-1.5 px-3 h-full border-b-2 border-primary text-on-surface text-[13px] font-medium transition-colors bg-primary/5">
                {isEditingTabName ? (
                  <input
                    ref={tabNameInputRef}
                    className="bg-transparent border-b border-primary text-primary text-xs font-semibold focus:outline-none w-28"
                    value={tabNameDraft}
                    onChange={(e) => setTabNameDraft(e.target.value)}
                    onBlur={() => { setProjectName(tabNameDraft || projectName); setIsEditingTabName(false); }}
                    onKeyDown={(e) => { if (e.key === 'Enter') { setProjectName(tabNameDraft || projectName); setIsEditingTabName(false); } }}
                    autoFocus
                  />
                ) : (
                  <span
                    className="truncate max-w-[140px] cursor-text"
                    title="Double-click to rename"
                    onDoubleClick={() => { setTabNameDraft(projectName); setIsEditingTabName(true); }}
                  >{projectName} *</span>
                )}
                <button
                  onClick={handleClearActiveArchitecture}
                  className="text-on-surface-variant hover:text-danger-ruby p-0.5 rounded transition-all cursor-pointer text-xs"
                  title="Close / Clear canvas"
                >✕</button>
              </div>
            )}

            {/* Saved Tabs */}
            {architectures.map((arch) => {
              const isActive = lastSavedId === arch.id;
              return (
                <div
                  key={arch.id}
                  onClick={() => { if (!isActive) handleLoad(arch.id); }}
                  className={`group flex items-center gap-1.5 px-3 h-full text-[13px] font-medium transition-colors cursor-pointer ${
                    isActive ? 'border-b-2 border-primary text-on-surface bg-primary/5' : 'text-on-surface-variant hover:text-on-surface'
                  }`}
                  title={`Switch to ${arch.name}`}
                >
                  <span className="truncate max-w-[120px]">{arch.name}</span>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteArchitecture(arch.id, arch.name);
                    }}
                    className="opacity-0 group-hover:opacity-100 hover:text-danger-ruby p-0.5 rounded transition-opacity text-xs"
                    title="Delete architecture"
                  >✕</button>
                </div>
              );
            })}

            {/* + New Tab Action */}
            <button
              onClick={handleNewArchitecture}
              className="flex items-center gap-1 px-2.5 py-1 ml-1 rounded text-xs text-on-surface-variant hover:text-primary hover:bg-surface-container transition-colors border border-dashed border-subtle"
              title="Create a new architecture"
            >
              <span className="material-symbols-outlined text-[14px]">add</span>
              <span>New</span>
            </button>
          </nav>
        </div>

        {/* Right Section Actions */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1 border-r border-subtle pr-3 mr-1">
            <button
              onClick={handleUndo}
              disabled={undoStack.current.length === 0}
              className="text-on-surface-variant hover:text-on-surface hover:bg-surface-container p-1.5 rounded transition-all disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
              title="Undo (Ctrl+Z)"
            >
              <span className="material-symbols-outlined text-[18px]">undo</span>
            </button>
            <button
              onClick={handleRedo}
              disabled={redoStack.current.length === 0}
              className="text-on-surface-variant hover:text-on-surface hover:bg-surface-container p-1.5 rounded transition-all disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
              title="Redo (Ctrl+Y)"
            >
              <span className="material-symbols-outlined text-[18px]">redo</span>
            </button>
            <button
              onClick={() => setShowMiniMap(!showMiniMap)}
              className="text-on-surface-variant hover:text-on-surface hover:bg-surface-container p-1.5 rounded transition-all cursor-pointer"
              title={showMiniMap ? 'Hide MiniMap' : 'Show MiniMap'}
            >
              <span className="material-symbols-outlined text-[18px]">map</span>
            </button>
            <button
              onClick={() => setShowShortcuts(true)}
              className="text-on-surface-variant hover:text-on-surface hover:bg-surface-container p-1.5 rounded transition-all cursor-pointer"
              title="Keyboard Shortcuts (?)"
            >
              <span className="material-symbols-outlined text-[18px]">keyboard</span>
            </button>
            <button
              onClick={handleClearActiveArchitecture}
              className="text-on-surface-variant hover:text-danger-ruby hover:bg-surface-container p-1.5 rounded transition-all cursor-pointer"
              title="Clear Canvas"
            >
              <span className="material-symbols-outlined text-[18px]">delete_sweep</span>
            </button>
          </div>

          <button
            onClick={handleSave}
            className="px-3.5 py-1.5 rounded-md text-[13px] font-medium border border-subtle text-on-surface hover:bg-surface-container hover:border-primary/40 transition-all cursor-pointer"
            title="Save Architecture (Ctrl+S)"
          >
            Save
          </button>
          <button
            onClick={handleOpenDeploy}
            className="px-4 py-1.5 rounded-md text-[13px] font-semibold bg-primary text-sidebar hover:bg-primary/90 transition-all shadow-[0_0_12px_rgba(0,240,255,0.3)] flex items-center gap-1.5 cursor-pointer active:scale-95"
            title="Deploy Architecture (BYOC Supported)"
          >
            <span className="material-symbols-outlined text-[16px]">rocket_launch</span>
            Deploy
          </button>
        </div>
      </header>

      {/* MAIN CONTENT AREA */}
      <div className="flex flex-1 overflow-hidden relative">
        {/* LEFT SIDEBAR: Resource Catalog */}
        {!isLeftCollapsed && (
          <aside
            style={{ width: `${leftWidth}px` }}
            className="hidden md:flex flex-col h-full bg-sidebar border-r border-subtle shrink-0 z-40 relative select-none"
          >
            <div className="p-4 border-b border-subtle">
              <div className="font-label-caps text-on-surface-variant mb-3 flex justify-between items-center text-[11px] tracking-wider">
                <span>RESOURCE CATALOG</span>
                <div className="flex items-center gap-1">
                  <button
                    onClick={handleNewArchitecture}
                    className="text-on-surface-variant hover:text-primary transition-colors"
                    title="Add new architecture"
                  >
                    <span className="material-symbols-outlined text-[16px]">add</span>
                  </button>
                  <button
                    onClick={() => setIsLeftCollapsed(true)}
                    className="text-on-surface-variant hover:text-on-surface transition-colors"
                    title="Collapse Sidebar"
                  >
                    <span className="material-symbols-outlined text-[16px]">chevron_left</span>
                  </button>
                </div>
              </div>

              {/* Search Bar with ⌘K */}
              <div className="relative flex items-center w-full bg-card-panel border border-subtle rounded-md px-3 py-1.5 mb-3 group focus-within:border-primary focus-within:shadow-[0_0_0_1px_rgba(0,240,255,0.2)] transition-all">
                <span className="material-symbols-outlined text-on-surface-variant text-[16px] mr-2">search</span>
                <input
                  type="text"
                  placeholder="Search resources..."
                  value={resourceSearch}
                  onChange={(e) => setResourceSearch(e.target.value)}
                  className="bg-transparent border-none outline-none text-[13px] w-full text-on-surface placeholder-on-surface-variant p-0 focus:ring-0"
                />
                {resourceSearch ? (
                  <button onClick={() => setResourceSearch('')} className="text-on-surface-variant hover:text-on-surface text-xs">✕</button>
                ) : (
                  <div className="flex items-center gap-0.5 font-code-sm text-[10px] text-on-surface-variant bg-surface-container px-1.5 py-0.5 rounded border border-subtle">
                    <span>⌘</span><span>K</span>
                  </div>
                )}
              </div>

              {/* Category Pills */}
              <div className="flex gap-1.5 overflow-x-auto scrollbar-hide pb-1">
                {(['Compute', 'Database', 'Network', 'Storage', 'Security', 'Monitoring'] as ResourceCategory[]).map((cat) => (
                  <button
                    key={cat}
                    onClick={() => { setActiveTab(cat); setResourceSearch(''); }}
                    className={`px-3 py-1 rounded-full text-[11px] font-medium whitespace-nowrap transition-colors ${
                      activeTab === cat && !resourceSearch
                        ? 'bg-primary/15 text-primary border border-primary/40'
                        : 'bg-surface-container text-on-surface-variant border border-subtle hover:text-on-surface'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            {/* Draggable Resource Cards */}
            <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-2">
              {(resourceSearch
                ? resourceOptions.filter((r) =>
                    r.label.toLowerCase().includes(resourceSearch.toLowerCase()) ||
                    r.subLabel.toLowerCase().includes(resourceSearch.toLowerCase())
                  )
                : activeResources
              ).map((resource) => {
                const colorBar =
                  resource.category === 'Compute' ? 'bg-warning-amber' :
                  resource.category === 'Database' ? 'bg-primary' :
                  resource.category === 'Network' ? 'bg-[#A855F7]' :
                  resource.category === 'Storage' ? 'bg-success-emerald' :
                  resource.category === 'Security' ? 'bg-danger-ruby' : 'bg-primary';

                return (
                  <div
                    key={resource.id}
                    draggable
                    onDragStart={(e) => onDragStart(e, resource)}
                    onClick={() => addResource(resource)}
                    className="bg-card-panel border border-subtle rounded-md p-3 relative overflow-hidden group hover:border-border-active cursor-grab active:cursor-grabbing transition-all select-none hover:shadow-lg hover:border-primary/40"
                    title="Drag onto canvas or click to add"
                  >
                    <div className={`absolute left-0 top-0 bottom-0 w-1 ${colorBar}`} />
                    <div className="flex items-start gap-3 pl-1">
                      <div className="bg-surface-container-high p-1.5 rounded border border-subtle text-primary">
                        <span className="material-symbols-outlined text-[18px]">{resource.icon}</span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-[13px] font-medium text-on-surface truncate">{resource.label}</div>
                        <div className="font-code-sm text-[11px] text-on-surface-variant mt-0.5 truncate">{resource.subLabel}</div>
                      </div>
                      <div className="ml-auto opacity-60 group-hover:opacity-100 transition-opacity text-primary">
                        <span className="material-symbols-outlined text-[16px]">drag_indicator</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </aside>
        )}

        {/* Resizer Left */}
        {!isLeftCollapsed && (
          <div
            onMouseDown={(e) => { e.preventDefault(); setIsResizingLeft(true); }}
            className="w-1 hover:w-1.5 bg-subtle hover:bg-primary cursor-col-resize z-40 transition-all select-none"
          />
        )}

        {/* CENTER CANVAS & WORKSPACE */}
        <main className="flex-1 flex flex-col relative overflow-hidden bg-canvas">
          {/* Canvas area */}
          <div
            ref={reactFlowWrapper}
            onDragOver={onDragOver}
            onDrop={onDrop}
            className="flex-1 relative w-full h-full overflow-hidden bg-dot-grid"
          >
            {/* Radial Glow */}
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[700px] h-[700px] bg-primary/5 rounded-full blur-[100px] pointer-events-none" />
            <div className="absolute top-4 left-4 font-metric-xl text-on-surface-variant opacity-10 pointer-events-none z-0">
              INFRA_MAP_V2.1
            </div>

            {/* Expand sidebar buttons if collapsed */}
            {isLeftCollapsed && (
              <button
                onClick={() => setIsLeftCollapsed(false)}
                className="absolute top-4 left-4 z-40 px-3 py-1.5 rounded-md bg-surface-container border border-subtle text-primary text-xs flex items-center gap-1.5 shadow-lg cursor-pointer"
              >
                <span className="material-symbols-outlined text-[16px]">chevron_right</span>
                Resources
              </button>
            )}

            {isRightCollapsed && (
              <button
                onClick={() => setIsRightCollapsed(false)}
                className="absolute top-4 right-4 z-40 px-3 py-1.5 rounded-md bg-surface-container border border-subtle text-primary text-xs flex items-center gap-1.5 shadow-lg cursor-pointer"
              >
                Properties
                <span className="material-symbols-outlined text-[16px]">chevron_left</span>
              </button>
            )}

            {/* Empty Canvas State */}
            {nodes.length === 0 && (
              <div className="absolute inset-0 flex items-center justify-center z-10 pointer-events-none">
                <div className="text-center p-8 rounded-2xl glass-panel max-w-sm border border-dashed border-subtle">
                  <div className="w-14 h-14 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center mx-auto mb-3 text-primary">
                    <span className="material-symbols-outlined text-3xl">account_tree</span>
                  </div>
                  <div className="text-on-surface font-semibold text-sm mb-1">Canvas is empty</div>
                  <div className="text-on-surface-variant text-xs mb-3">Drag services from the left catalog or use AI Panel</div>
                  <button
                    onClick={() => {
                      if (phase2Open && phase2Tab === 'ai') {
                        setPhase2Open(false);
                      } else {
                        setPhase2Tab('ai');
                        setPhase2Open(true);
                      }
                    }}
                    className="pointer-events-auto px-3 py-1 rounded bg-primary/10 border border-primary/30 text-primary text-xs hover:bg-primary/20 transition-all font-mono cursor-pointer"
                  >
                    Open AI Panel
                  </button>
                </div>
              </div>
            )}

            <ReactFlow
              nodes={nodes}
              edges={edges}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onInit={setReactFlowInstance}
              onDrop={onDrop}
              onDragOver={onDragOver}
              proOptions={{ hideAttribution: true }}
              onConnect={(params) => { pushSnapshot(nodes, edges); setEdges((current) => addEdge({ ...params, animated: true }, current)); }}
              onReconnect={(oldEdge, newConnection) => setEdges((els) => reconnectEdge(oldEdge, newConnection, els))}
              onEdgeClick={(_, edge) => {
                pushSnapshot(nodes, edges);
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
                  position="bottom-right"
                  pannable
                  zoomable
                  nodeColor={(node) => {
                    const type = (node.data as any)?.type;
                    if (type === 'compute') return '#F59E0B';
                    if (type === 'storage') return '#10B981';
                    if (type === 'network') return '#A855F7';
                    if (type === 'security') return '#EF4444';
                    return '#00F0FF';
                  }}
                  maskColor="rgba(9, 11, 16, 0.8)"
                  nodeStrokeColor="rgba(0, 240, 255, 0.4)"
                  nodeBorderRadius={4}
                />
              )}
              <Controls />
              <Background color="rgba(255,255,255,0.05)" gap={20} size={1} />
            </ReactFlow>

            {/* Bottom Floating Dock */}
            <div className="absolute bottom-6 left-1/2 -translate-x-1/2 glass-panel rounded-full px-2 py-1.5 flex items-center gap-1 z-20 shadow-2xl">
              <button
                onClick={() => {
                  if (phase2Open && phase2Tab === 'validate') setPhase2Open(false);
                  else handleValidate();
                }}
                disabled={phase2Loading}
                className={`px-3 py-1.5 rounded-full text-[12px] font-medium transition-colors flex items-center gap-1.5 cursor-pointer ${
                  phase2Tab === 'validate' && phase2Open
                    ? 'bg-primary/15 text-primary border border-primary/30'
                    : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container'
                }`}
              >
                <span className="material-symbols-outlined text-[16px]">rule</span> Validate
              </button>
              <button
                onClick={() => {
                  if (phase2Open && phase2Tab === 'cost') setPhase2Open(false);
                  else handleCost();
                }}
                disabled={phase2Loading}
                className={`px-3 py-1.5 rounded-full text-[12px] font-medium transition-colors flex items-center gap-1.5 cursor-pointer ${
                  phase2Tab === 'cost' && phase2Open
                    ? 'bg-primary/15 text-primary border border-primary/30'
                    : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container'
                }`}
              >
                <span className="material-symbols-outlined text-[16px]">payments</span> Cost Estimate
              </button>
              <button
                onClick={() => {
                  if (phase2Open && phase2Tab === 'terraform') setPhase2Open(false);
                  else handleGenerateTerraform();
                }}
                disabled={phase2Loading}
                className={`px-3 py-1.5 rounded-full text-[12px] font-medium transition-colors flex items-center gap-1.5 cursor-pointer ${
                  phase2Tab === 'terraform' && phase2Open
                    ? 'bg-primary/15 text-primary border border-primary/30'
                    : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container'
                }`}
              >
                <span className="material-symbols-outlined text-[16px]">terminal</span> Terraform Code
              </button>
              <div className="w-px h-4 bg-subtle mx-1" />
              <button
                onClick={() => {
                  if (phase2Open && phase2Tab === 'ai') {
                    setPhase2Open(false);
                  } else {
                    setPhase2Tab('ai');
                    setPhase2Open(true);
                  }
                }}
                className={`px-4 py-1.5 rounded-full text-[12px] font-medium flex items-center gap-1.5 transition-all cursor-pointer ${
                  phase2Tab === 'ai' && phase2Open
                    ? 'bg-primary text-sidebar font-bold shadow-[0_0_12px_rgba(0,240,255,0.4)]'
                    : 'bg-primary/10 text-primary border border-primary/30 shadow-[0_0_10px_rgba(0,240,255,0.1)] hover:bg-primary/20'
                }`}
              >
                <span className="material-symbols-outlined text-[16px] animate-pulse">auto_awesome</span> AI Panel
              </button>
              <button
                onClick={handleOpenDeploy}
                className="px-4 py-1.5 rounded-full text-[12px] font-medium text-sidebar bg-on-surface hover:bg-white transition-colors flex items-center gap-1.5 ml-1 font-semibold cursor-pointer"
              >
                <span className="material-symbols-outlined text-[16px]">rocket_launch</span> Deploy Engine
              </button>
            </div>
          </div>

          {/* Action Center Drawer (Expandable & Resizable Bottom Drawer) */}
          {phase2Open && (
            <div
              style={{
                height: isDrawerMaximized ? 'calc(100vh - 56px)' : `${drawerHeight}px`,
                maxHeight: 'calc(100vh - 56px)'
              }}
              className="w-full bg-sidebar border-t border-subtle z-30 flex flex-col shadow-[0_-10px_30px_rgba(0,0,0,0.5)] transition-[height] duration-150 relative"
            >
              {/* Drawer Top Resizer Handle */}
              {!isDrawerMaximized && (
                <div
                  onMouseDown={(e) => { e.preventDefault(); setIsResizingDrawer(true); }}
                  className="h-2 w-full bg-transparent hover:bg-primary/20 cursor-row-resize z-40 transition-colors flex items-center justify-center group shrink-0 select-none"
                  title="Drag to resize panel height"
                >
                  <div className="w-10 h-1 rounded-full bg-subtle group-hover:bg-primary transition-colors" />
                </div>
              )}

              {/* Drawer Header */}
              <div className="h-10 border-b border-subtle flex items-center justify-between px-4 bg-surface-container-lowest shrink-0">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-primary text-[16px]" style={{ fontVariationSettings: "'FILL' 1" }}>
                    {phase2Tab === 'validate' ? 'rule' : phase2Tab === 'cost' ? 'payments' : phase2Tab === 'terraform' ? 'terminal' : 'auto_awesome'}
                  </span>
                  <h2 className="font-medium text-[13px] text-on-surface m-0 capitalize">
                    {phase2Tab === 'validate' ? 'Pre-Flight Architecture Validation' : phase2Tab === 'cost' ? 'Monthly Cost Projection' : phase2Tab === 'terraform' ? 'Generated Terraform Blueprint' : 'AI Infrastructure Panel'}
                  </h2>
                  {phase2Tab === 'validate' && validationResult && (
                    <span className="bg-primary/10 text-primary border border-primary/30 px-1.5 py-0 rounded font-label-caps text-[10px] ml-2">
                      {validationResult.valid ? 'PASSED' : `${validationResult.error_count} ISSUES`}
                    </span>
                  )}
                  {phase2Tab === 'cost' && costEstimate && (
                    <span className="bg-warning-amber/10 text-warning-amber border border-warning-amber/30 px-1.5 py-0 rounded font-label-caps text-[10px] ml-2">
                      ${costEstimate.monthly_estimate.toFixed(2)}/MO
                    </span>
                  )}
                  {phase2Loading && (
                    <span className="flex items-center gap-1.5 text-primary text-[11px] font-mono ml-3 bg-primary/10 px-2 py-0.5 rounded border border-primary/20">
                      <span className="w-1.5 h-1.5 rounded-full bg-primary animate-ping" />
                      Processing...
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => setIsDrawerMaximized(!isDrawerMaximized)}
                    className="p-1 text-on-surface-variant hover:text-on-surface hover:bg-surface-container rounded transition-colors cursor-pointer"
                    title={isDrawerMaximized ? 'Restore height' : 'Maximize window'}
                  >
                    <span className="material-symbols-outlined text-[16px]">
                      {isDrawerMaximized ? 'collapse_content' : 'expand_content'}
                    </span>
                  </button>
                  <button
                    onClick={() => setPhase2Open(false)}
                    className="p-1 text-on-surface-variant hover:text-on-surface hover:bg-surface-container rounded transition-colors cursor-pointer"
                    title="Close Panel"
                  >
                    <span className="material-symbols-outlined text-[16px]">close</span>
                  </button>
                </div>
              </div>

              {/* Drawer Content Views */}
              <div className="flex flex-1 overflow-hidden">
                {/* 1. AI COPILOT VIEW */}
                {phase2Tab === 'ai' && (
                  <div className="flex flex-col flex-1 overflow-hidden">
                    {/* Natural Language Prompt Bar */}
                    <div className="p-3 border-b border-subtle bg-surface-container-lowest flex gap-2 items-center shrink-0">
                      <div className="flex-1 relative flex items-center">
                        <span className="material-symbols-outlined absolute left-3 text-primary text-[18px] pointer-events-none select-none">auto_awesome</span>
                        <input
                          value={aiPrompt}
                          onChange={(e) => setAiPrompt(e.target.value)}
                          onKeyDown={(e) => e.key === 'Enter' && handleAiGenerate()}
                          placeholder="Ask AI to analyze architecture, optimize costs, or generate resources..."
                          className="w-full bg-card-panel border border-subtle focus:border-primary rounded-md pl-10 pr-4 py-2 text-[13px] text-on-surface placeholder-on-surface-variant focus:outline-none focus:ring-1 focus:ring-primary/50 transition-all font-body-md"
                        />
                      </div>
                      <button
                        onClick={handleAiGenerate}
                        disabled={phase2Loading || !aiPrompt.trim()}
                        className="bg-primary text-sidebar px-4 py-2 rounded-md font-semibold text-[13px] hover:bg-primary/90 transition-colors disabled:opacity-40 flex items-center gap-1.5 cursor-pointer"
                      >
                        {phase2Loading ? (
                          <>
                            <span className="w-3.5 h-3.5 border-2 border-sidebar border-t-transparent rounded-full animate-spin" />
                            <span>Analyzing...</span>
                          </>
                        ) : (
                          'Analyze'
                        )}
                      </button>
                      <button
                        onClick={handleAiAnalyze}
                        disabled={phase2Loading}
                        className="bg-surface-container border border-subtle text-on-surface px-3 py-2 rounded-md text-[13px] hover:bg-surface-container-high transition-colors cursor-pointer disabled:opacity-40"
                      >
                        Auto-Audit
                      </button>
                    </div>

                    <div className="flex flex-1 overflow-hidden">
                      {/* Left: Insights Table */}
                      <div className="flex-1 overflow-y-auto border-r border-subtle bg-canvas">
                        {aiProposal ? (
                          <div className="p-4 space-y-3">
                            <div className="text-primary font-semibold text-xs uppercase tracking-wider">AI Architecture Proposal Ready</div>
                            <div className="text-xs text-on-surface leading-relaxed">{aiProposal.explanation}</div>
                            <div className="flex gap-2 pt-2">
                              <button
                                onClick={handleAcceptProposal}
                                className="px-4 py-1.5 rounded bg-success-emerald text-black font-semibold text-xs hover:brightness-110 cursor-pointer"
                              >Apply to Canvas</button>
                              <button
                                onClick={() => setAiProposal(null)}
                                className="px-3 py-1.5 rounded bg-surface-container text-on-surface-variant text-xs hover:bg-surface-container-high cursor-pointer"
                              >Dismiss</button>
                            </div>
                          </div>
                        ) : (
                          <table className="w-full text-left border-collapse">
                            <thead className="sticky top-0 bg-sidebar border-b border-subtle z-10">
                              <tr>
                                <th className="py-2 px-4 font-label-caps text-on-surface-variant w-28 border-b border-subtle">Severity</th>
                                <th className="py-2 px-4 font-label-caps text-on-surface-variant w-36 border-b border-subtle">Category</th>
                                <th className="py-2 px-4 font-label-caps text-on-surface-variant border-b border-subtle">Resource / Insight</th>
                                <th className="py-2 px-4 font-label-caps text-on-surface-variant text-right w-20 border-b border-subtle">Action</th>
                              </tr>
                            </thead>
                            <tbody className="font-body-md text-[13px]">
                              <tr className="border-b border-subtle hover:bg-surface-container/50 transition-colors cursor-pointer bg-primary/5 group relative">
                                <td className="py-2.5 px-4">
                                  <div className="inline-flex items-center gap-1.5 bg-danger-ruby/10 text-danger-ruby border border-danger-ruby/30 px-2 py-0.5 rounded font-label-caps text-[10px]">
                                    <div className="w-1.5 h-1.5 rounded-full bg-danger-ruby" />
                                    HIGH
                                  </div>
                                </td>
                                <td className="py-2.5 px-4 text-on-surface-variant text-xs flex items-center gap-1.5 mt-1">
                                  <span className="material-symbols-outlined text-[15px]">payments</span> Cost Optimization
                                </td>
                                <td className="py-2.5 px-4">
                                  <div className="flex flex-col gap-0.5">
                                    <span className="font-code-sm text-primary text-xs">i-0a1b2c3d4e5f6g7h8</span>
                                    <span className="text-on-surface text-xs">Overprovisioned EC2 instance detected. Downgrading to t3.medium will save ~$45/mo.</span>
                                  </div>
                                </td>
                                <td className="py-2.5 px-4 text-right">
                                  <button className="text-primary hover:underline font-label-caps text-[11px] cursor-pointer">Review</button>
                                </td>
                              </tr>
                              <tr className="border-b border-subtle hover:bg-surface-container/50 transition-colors cursor-pointer">
                                <td className="py-2.5 px-4">
                                  <div className="inline-flex items-center gap-1.5 bg-success-emerald/10 text-success-emerald border border-success-emerald/30 px-2 py-0.5 rounded font-label-caps text-[10px]">
                                    <span className="material-symbols-outlined text-[12px]">check</span>
                                    RESOLVED
                                  </div>
                                </td>
                                <td className="py-2.5 px-4 text-on-surface-variant text-xs flex items-center gap-1.5 mt-1">
                                  <span className="material-symbols-outlined text-[15px]">shield_lock</span> Security
                                </td>
                                <td className="py-2.5 px-4">
                                  <div className="flex flex-col gap-0.5">
                                    <span className="font-code-sm text-on-surface-variant text-xs">sg-0987654321fedcba</span>
                                    <span className="text-on-surface text-xs">Port 22 closed to 0.0.0.0/0. IAM roles correctly scoped.</span>
                                  </div>
                                </td>
                                <td className="py-2.5 px-4 text-right" />
                              </tr>
                              <tr className="border-b border-subtle hover:bg-surface-container/50 transition-colors cursor-pointer group">
                                <td className="py-2.5 px-4">
                                  <div className="inline-flex items-center gap-1.5 bg-warning-amber/10 text-warning-amber border border-warning-amber/30 px-2 py-0.5 rounded font-label-caps text-[10px]">
                                    <div className="w-1.5 h-1.5 rounded-full bg-warning-amber" />
                                    MEDIUM
                                  </div>
                                </td>
                                <td className="py-2.5 px-4 text-on-surface-variant text-xs flex items-center gap-1.5 mt-1">
                                  <span className="material-symbols-outlined text-[15px]">speed</span> Performance
                                </td>
                                <td className="py-2.5 px-4">
                                  <div className="flex flex-col gap-0.5">
                                    <span className="font-code-sm text-on-surface-variant text-xs">rds-cluster-prod-1</span>
                                    <span className="text-on-surface text-xs">High IOPS utilization detected during peak hours. Consider provisioning higher IOPS.</span>
                                  </div>
                                </td>
                                <td className="py-2.5 px-4 text-right">
                                  <button className="text-primary hover:underline font-label-caps text-[11px] cursor-pointer">Review</button>
                                </td>
                              </tr>
                            </tbody>
                          </table>
                        )}
                      </div>

                      {/* Right: Code Preview Panel */}
                      <div className="w-[380px] bg-card-panel flex flex-col border-l border-subtle shrink-0">
                        <div className="px-4 py-2 border-b border-subtle bg-surface-container-lowest flex items-center justify-between shrink-0">
                          <span className="font-label-caps text-on-surface-variant flex items-center gap-2 text-[11px]">
                            <span className="material-symbols-outlined text-[15px]">code</span> Suggested Fix
                          </span>
                          <div className="flex gap-2">
                            <button
                              onClick={() => navigator.clipboard.writeText('resource "aws_instance" "web_server" {\n  ami = "ami-0c55b159cbfafe1f0"\n  instance_type = "t3.medium"\n}')}
                              className="px-2 py-0.5 bg-surface hover:bg-surface-container border border-subtle rounded text-on-surface font-label-caps text-[10px] transition-colors cursor-pointer"
                            >Copy</button>
                            <button className="px-2 py-0.5 bg-primary/10 text-primary border border-primary/30 hover:bg-primary/20 rounded font-label-caps text-[10px] transition-colors cursor-pointer">Apply</button>
                          </div>
                        </div>
                        <div className="flex-1 p-4 overflow-y-auto font-code-sm text-[11px] bg-card-panel text-on-surface-variant">
                          <pre className="m-0 leading-relaxed">
                            <span className="syntax-keyword">resource</span> <span className="syntax-string">"aws_instance"</span> <span className="syntax-string">"web_server"</span> {'{\n'}
                            {'  '}<span className="syntax-function">ami</span>           = <span className="syntax-string">"ami-0c55b159cbfafe1f0"</span>{'\n'}
                            <span className="syntax-comment">{'  '}# AI Suggestion: Downgrade instance type{'\n'}</span>
                            <span className="syntax-comment line-through opacity-50">{'  '}# instance_type = "m5.large"{'\n'}</span>
                            {'  '}<span className="syntax-function text-primary font-bold">instance_type</span> = <span className="syntax-string text-primary">"t3.medium"</span>{'\n\n'}
                            {'  '}<span className="syntax-keyword">tags</span> = {'{\n'}
                            {'    '}Name        = <span className="syntax-string">"prod-web-01"</span>{'\n'}
                            {'    '}Environment = <span className="syntax-string">"production"</span>{'\n'}
                            {'    '}ManagedBy   = <span className="syntax-string">"terraform"</span>{'\n'}
                            {'  }'}{'\n'}
                            {'}'}
                          </pre>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* 2. TERRAFORM VIEW */}
                {phase2Tab === 'terraform' && (
                  <div className="flex flex-col flex-1 overflow-hidden p-4">
                    {phase2Loading ? (
                      <div className="flex-1 flex flex-col items-center justify-center text-center p-8">
                        <div className="relative mb-4">
                          <div className="w-12 h-12 rounded-full border-2 border-primary/20 border-t-primary animate-spin" />
                          <div className="absolute inset-0 flex items-center justify-center">
                            <span className="material-symbols-outlined text-[20px] text-primary">terminal</span>
                          </div>
                        </div>
                        <div className="text-sm font-semibold text-on-surface mb-1">Synthesizing Terraform Blueprint</div>
                        <div className="text-xs text-on-surface-variant font-mono flex items-center gap-2">
                          <span className="w-1.5 h-1.5 rounded-full bg-primary animate-ping" />
                          Generating declarative HCL & provider definitions...
                        </div>
                      </div>
                    ) : terraformResult ? (
                      <div className="flex flex-col flex-1 overflow-hidden gap-3 animate-in fade-in duration-200">
                        <div className="flex items-center justify-between">
                          <div className="flex gap-1.5">
                            {(Object.keys(terraformResult.files) as Array<keyof TerraformResult['files']>).map((fname) => (
                              <button
                                key={fname}
                                onClick={() => setTfActiveFile(fname)}
                                className={`px-3 py-1 rounded text-xs font-mono transition-all cursor-pointer ${
                                  tfActiveFile === fname ? 'bg-primary/15 text-primary border border-primary/30' : 'bg-surface-container text-on-surface-variant border border-subtle hover:text-on-surface'
                                }`}
                              >{fname.replace('_', '.')}</button>
                            ))}
                          </div>
                          <div className="flex gap-2">
                            <button
                              onClick={() => navigator.clipboard.writeText(terraformResult.files[tfActiveFile] || '')}
                              className="px-3 py-1 rounded bg-surface-container border border-subtle text-xs text-on-surface hover:bg-surface-container-high transition-colors flex items-center gap-1 cursor-pointer"
                            >
                              <span className="material-symbols-outlined text-[14px]">content_copy</span> Copy
                            </button>
                            <button
                              onClick={() => {
                                const all = Object.entries(terraformResult.files).map(([k, v]) => `# === ${k.replace('_','.')} ===\n${v}`).join('\n\n');
                                const blob = new Blob([all], { type: 'text/plain' });
                                const url = URL.createObjectURL(blob);
                                const a = document.createElement('a'); a.href = url; a.download = 'terraform.tf'; a.click();
                                URL.revokeObjectURL(url);
                              }}
                              className="px-3 py-1 rounded bg-primary text-sidebar text-xs font-bold hover:bg-primary/90 transition-colors flex items-center gap-1 cursor-pointer"
                            >
                              <span className="material-symbols-outlined text-[14px]">download</span> Export .tf
                            </button>
                          </div>
                        </div>
                        <pre className="flex-1 bg-card-panel border border-subtle rounded-lg p-4 font-code-sm text-xs text-on-surface overflow-auto leading-relaxed">
                          {terraformResult.files[tfActiveFile] || '# (empty)'}
                        </pre>
                      </div>
                    ) : (
                      <div className="flex-1 flex flex-col items-center justify-center text-center p-8">
                        <span className="material-symbols-outlined text-3xl text-on-surface-variant mb-2">code_blocks</span>
                        <div className="text-on-surface font-semibold text-xs mb-1">No Terraform Blueprint Generated Yet</div>
                        <button
                          onClick={handleGenerateTerraform}
                          className="mt-2 px-4 py-1.5 rounded-lg bg-primary text-sidebar text-xs font-bold hover:bg-primary/90 cursor-pointer"
                        >
                          Generate Terraform Now
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* 3. COST VIEW */}
                {phase2Tab === 'cost' && (
                  <div className="flex-1 overflow-y-auto p-4 space-y-4">
                    {costEstimate ? (
                      <>
                        <div className="flex items-center justify-between p-4 rounded-lg bg-card-panel border border-subtle">
                          <div>
                            <div className="text-xs text-on-surface-variant">Estimated Monthly Total</div>
                            <div className="text-2xl font-bold text-warning-amber font-metric-xl mt-1">${costEstimate.monthly_estimate.toFixed(2)}/mo</div>
                          </div>
                          <div className="text-right text-xs text-on-surface-variant font-mono">
                            Region: {costEstimate.region}
                          </div>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                          {costEstimate.resources.map((r, idx) => (
                            <div key={idx} className="p-3 rounded-lg bg-card-panel border border-subtle flex justify-between items-center">
                              <div>
                                <div className="text-xs font-medium text-on-surface">{r.resource_name}</div>
                                <div className="text-[11px] text-on-surface-variant">{r.description}</div>
                              </div>
                              <div className="text-xs font-bold text-warning-amber font-mono">
                                {r.monthly_cost_usd > 0 ? `$${r.monthly_cost_usd.toFixed(2)}` : 'Free'}
                              </div>
                            </div>
                          ))}
                        </div>
                      </>
                    ) : (
                      <div className="flex-1 flex items-center justify-center text-on-surface-variant text-xs">
                        Calculating AWS cost estimate...
                      </div>
                    )}
                  </div>
                )}

                {/* 4. VALIDATE VIEW */}
                {phase2Tab === 'validate' && (
                  <div className="flex-1 overflow-y-auto p-4 space-y-3">
                    {/* Real-time toolbar & Clear control */}
                    <div className="flex items-center justify-between pb-2 border-b border-subtle">
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => setRealtimeValidation(!realtimeValidation)}
                          className={`flex items-center gap-1.5 text-[11px] font-mono px-2.5 py-1 rounded border transition-all cursor-pointer ${
                            realtimeValidation
                              ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/20'
                              : 'bg-card-panel text-on-surface-variant border-subtle hover:border-primary'
                          }`}
                          title="Toggle automatic real-time validation on canvas edits"
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${realtimeValidation ? 'bg-emerald-400 animate-pulse' : 'bg-on-surface-variant'}`} />
                          REAL-TIME: {realtimeValidation ? 'ACTIVE' : 'PAUSED'}
                        </button>
                        <span className="text-[11px] text-on-surface-variant hidden sm:inline">
                          Updates live as you build
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={handleValidate}
                          className="px-2.5 py-1 rounded bg-card-panel border border-subtle text-xs text-on-surface hover:border-primary hover:text-primary transition-colors flex items-center gap-1 cursor-pointer"
                          title="Run fresh validation from current canvas"
                        >
                          <span className="material-symbols-outlined text-[14px]">refresh</span> Re-validate
                        </button>
                        <button
                          onClick={() => setValidationResult(null)}
                          className="px-2.5 py-1 rounded bg-card-panel border border-subtle text-xs text-on-surface-variant hover:text-danger-ruby hover:border-danger-ruby/40 transition-colors flex items-center gap-1 cursor-pointer"
                          title="Clear all validation findings"
                        >
                          <span className="material-symbols-outlined text-[14px]">delete_sweep</span> Clear All
                        </button>
                      </div>
                    </div>

                    {validationResult ? (
                      <>
                        <div className="flex items-center justify-between p-3 rounded-lg bg-card-panel border border-subtle">
                          <div className="flex items-center gap-3">
                            <span className={`material-symbols-outlined text-[20px] ${validationResult.valid ? 'text-success-emerald' : 'text-danger-ruby'}`}>
                              {validationResult.valid ? 'check_circle' : 'cancel'}
                            </span>
                            <div>
                              <span className="text-xs font-semibold text-on-surface">
                                {validationResult.valid ? 'Architecture configuration is valid and ready for IaC deployment.' : 'Validation errors detected.'}
                              </span>
                              <div className="text-[11px] text-on-surface-variant">
                                {validationResult.findings.length} total finding{validationResult.findings.length !== 1 ? 's' : ''} ({validationResult.error_count} errors, {validationResult.warning_count} warnings)
                              </div>
                            </div>
                          </div>
                        </div>
                        {validationResult.findings.map((f, idx) => (
                          <div key={idx} className="p-3 rounded-lg bg-card-panel border border-subtle flex items-start justify-between gap-3 group">
                            <div className="flex items-start gap-3">
                              <span className={`material-symbols-outlined text-[18px] shrink-0 mt-0.5 ${f.severity === 'error' ? 'text-danger-ruby' : 'text-warning-amber'}`}>
                                {f.severity === 'error' ? 'error' : 'warning'}
                              </span>
                              <div>
                                <div className="text-xs font-medium text-on-surface">{f.title}</div>
                                <div className="text-[11px] text-on-surface-variant mt-0.5">{f.description}</div>
                              </div>
                            </div>
                            <button
                              onClick={() => {
                                const newFindings = validationResult.findings.filter((_, i) => i !== idx);
                                setValidationResult({
                                  ...validationResult,
                                  findings: newFindings,
                                  error_count: newFindings.filter((x) => x.severity === 'error').length,
                                  warning_count: newFindings.filter((x) => x.severity === 'warning').length,
                                  valid: newFindings.filter((x) => x.severity === 'error').length === 0,
                                });
                              }}
                              className="text-on-surface-variant hover:text-danger-ruby p-1 rounded opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer shrink-0"
                              title="Dismiss this finding"
                            >
                              <span className="material-symbols-outlined text-[14px]">close</span>
                            </button>
                          </div>
                        ))}
                      </>
                    ) : (
                      <div className="flex-1 flex flex-col items-center justify-center text-center p-8 text-on-surface-variant text-xs">
                        <span className="material-symbols-outlined text-3xl mb-2 text-primary" style={{ fontVariationSettings: "'FILL' 1" }}>verified_user</span>
                        <div className="text-on-surface font-semibold text-xs mb-1">Previous Validation Cleared</div>
                        <div className="text-on-surface-variant text-[11px] max-w-xs mb-3">
                          All findings have been cleared. Click below or make changes on the canvas to validate live.
                        </div>
                        <button
                          onClick={handleValidate}
                          className="px-3 py-1.5 rounded-lg bg-primary text-sidebar text-xs font-bold hover:bg-primary/90 transition-colors cursor-pointer flex items-center gap-1.5"
                        >
                          <span className="material-symbols-outlined text-[14px]">rule</span> Run Validation
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </main>

        {/* Resizer Right */}
        {!isRightCollapsed && (
          <div
            onMouseDown={(e) => { e.preventDefault(); setIsResizingRight(true); }}
            className="w-1 hover:w-1.5 bg-subtle hover:bg-primary cursor-col-resize z-40 transition-all select-none"
          />
        )}

        {/* RIGHT SIDEBAR (Properties Inspector) */}
        {!isRightCollapsed && (
          <aside
            style={{ width: `${rightWidth}px` }}
            className="hidden xl:flex flex-col h-full bg-sidebar border-l border-subtle shrink-0 z-40 select-none overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-subtle font-label-caps text-on-surface-variant flex items-center justify-between text-[11px] tracking-wider">
              <span className="flex items-center gap-1.5">
                <span className="material-symbols-outlined text-[16px]">tune</span> PROPERTIES
              </span>
              <button
                onClick={() => setIsRightCollapsed(true)}
                className="text-on-surface-variant hover:text-on-surface transition-colors"
                title="Collapse Inspector"
              >
                <span className="material-symbols-outlined text-[16px]">chevron_right</span>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto">
              {selectedNode ? (
                <div className="p-4 space-y-4">
                  <div className="flex items-center gap-3 pb-3 border-b border-subtle">
                    <div className="w-8 h-8 rounded bg-primary/10 border border-primary/20 flex items-center justify-center text-primary">
                      <span className="material-symbols-outlined text-[18px]">memory</span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-on-surface truncate">{selectedNode.data.label}</div>
                      <div className="text-[10px] text-primary font-mono">{selectedNode.data.providerType}</div>
                    </div>
                  </div>

                  {/* Resource Label Field */}
                  <div>
                    <label className="block text-[11px] font-label-caps text-on-surface-variant mb-1">RESOURCE NAME</label>
                    <input
                      className="w-full bg-card-panel border border-subtle rounded-md px-3 py-1.5 text-xs text-on-surface focus:border-primary focus:outline-none transition-all font-mono"
                      type="text"
                      value={selectedNode.data.label}
                      onChange={(e) => updateSelectedNode({ label: e.target.value })}
                    />
                  </div>

                  {/* Dynamic EC2 Fields */}
                  {selectedNode.data.providerType === 'aws_instance' && (
                    <>
                      <div>
                        <label className="block text-[11px] font-label-caps text-on-surface-variant mb-1">INSTANCE TYPE</label>
                        <select
                          className="w-full bg-card-panel border border-subtle rounded-md px-3 py-1.5 text-xs text-on-surface focus:border-primary focus:outline-none transition-all"
                          value={String(selectedNode.data.properties?.instance_type ?? 't3.medium')}
                          onChange={(e) => updateSelectedNode({ properties: { ...(selectedNode.data.properties ?? {}), instance_type: e.target.value } })}
                        >
                          <option value="t2.micro">t2.micro (1 vCPU, 1 GB)</option>
                          <option value="t3.micro">t3.micro (2 vCPU, 1 GB)</option>
                          <option value="t3.small">t3.small (2 vCPU, 2 GB)</option>
                          <option value="t3.medium">t3.medium (2 vCPU, 4 GB)</option>
                          <option value="m5.large">m5.large (2 vCPU, 8 GB)</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-label-caps text-on-surface-variant mb-1">AMI ID</label>
                        <input
                          className="w-full bg-card-panel border border-subtle rounded-md px-3 py-1.5 text-xs text-on-surface focus:border-primary focus:outline-none transition-all font-mono"
                          type="text"
                          value={String(selectedNode.data.properties?.ami ?? 'ami-0c55b159cbfafe1f0')}
                          onChange={(e) => updateSelectedNode({ properties: { ...(selectedNode.data.properties ?? {}), ami: e.target.value } })}
                        />
                      </div>

                      {/* Cloud App Deployment Section */}
                      <div className="pt-3 border-t border-subtle space-y-3">
                        <div className="flex items-center justify-between">
                          <label className="text-[11px] font-label-caps text-primary font-semibold flex items-center gap-1.5">
                            <span className="material-symbols-outlined text-[15px]">rocket_launch</span>
                            DEPLOY CLOUD APP
                          </label>
                          <span className="text-[9px] px-1.5 py-0.5 rounded bg-primary/10 text-primary border border-primary/20 font-mono">
                            Auto User-Data
                          </span>
                        </div>

                        <div>
                          <label className="block text-[10px] font-label-caps text-on-surface-variant mb-1">DEPLOYMENT SOURCE</label>
                          <select
                            className="w-full bg-card-panel border border-subtle rounded-md px-3 py-1.5 text-xs text-on-surface focus:border-primary focus:outline-none transition-all font-mono"
                            value={String(selectedNode.data.properties?.app_type ?? (selectedNode.data.properties?.docker_image ? 'docker' : selectedNode.data.properties?.git_repo ? 'git' : selectedNode.data.properties?.user_data ? 'script' : 'none'))}
                            onChange={(e) => {
                              const type = e.target.value;
                              updateSelectedNode({
                                properties: {
                                  ...(selectedNode.data.properties ?? {}),
                                  app_type: type,
                                  ...(type === 'docker' && !selectedNode.data.properties?.docker_image ? { docker_image: 'nginx:alpine', app_port: 80, container_port: 80 } : {}),
                                  ...(type === 'git' && !selectedNode.data.properties?.git_repo ? { git_repo: '', app_port: 80, container_port: 80 } : {}),
                                }
                              });
                            }}
                          >
                            <option value="none">None (Infrastructure Only)</option>
                            <option value="docker">Docker Image (Docker Hub / ECR)</option>
                            <option value="git">Git Repository (GitHub / GitLab)</option>
                            <option value="script">Custom Startup Script (Bash)</option>
                          </select>
                        </div>

                        {/* When Docker Image selected */}
                        {String(selectedNode.data.properties?.app_type ?? (selectedNode.data.properties?.docker_image ? 'docker' : 'none')) === 'docker' && (
                          <div className="space-y-2.5 p-2.5 rounded-lg bg-surface-container-lowest/60 border border-primary/20">
                            <div>
                              <div className="flex justify-between items-center mb-1">
                                <label className="text-[10px] font-label-caps text-on-surface-variant">DOCKER IMAGE</label>
                                <div className="flex gap-1">
                                  {['nginx:alpine', 'httpd:alpine', 'ghost:alpine'].map(preset => (
                                    <button
                                      key={preset}
                                      type="button"
                                      onClick={() => updateSelectedNode({ properties: { ...(selectedNode.data.properties ?? {}), docker_image: preset, app_type: 'docker' } })}
                                      className="text-[9px] px-1.5 py-0.5 rounded bg-primary/10 hover:bg-primary/20 text-primary transition-colors cursor-pointer"
                                    >
                                      {preset.split(':')[0]}
                                    </button>
                                  ))}
                                </div>
                              </div>
                              <input
                                className="w-full bg-card-panel border border-subtle rounded-md px-3 py-1.5 text-xs text-on-surface focus:border-primary focus:outline-none transition-all font-mono"
                                type="text"
                                placeholder="e.g. nginx:alpine or user/my-app:v1"
                                value={String(selectedNode.data.properties?.docker_image ?? '')}
                                onChange={(e) => updateSelectedNode({ properties: { ...(selectedNode.data.properties ?? {}), docker_image: e.target.value, app_type: 'docker' } })}
                              />
                            </div>

                            <div className="grid grid-cols-2 gap-2">
                              <div>
                                <label className="block text-[10px] font-label-caps text-on-surface-variant mb-1">HOST PORT</label>
                                <input
                                  className="w-full bg-card-panel border border-subtle rounded-md px-2.5 py-1 text-xs text-on-surface focus:border-primary focus:outline-none transition-all font-mono"
                                  type="number"
                                  placeholder="80"
                                  value={Number(selectedNode.data.properties?.app_port ?? 80)}
                                  onChange={(e) => updateSelectedNode({ properties: { ...(selectedNode.data.properties ?? {}), app_port: parseInt(e.target.value) || 80 } })}
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] font-label-caps text-on-surface-variant mb-1">CONTAINER PORT</label>
                                <input
                                  className="w-full bg-card-panel border border-subtle rounded-md px-2.5 py-1 text-xs text-on-surface focus:border-primary focus:outline-none transition-all font-mono"
                                  type="number"
                                  placeholder="80"
                                  value={Number(selectedNode.data.properties?.container_port ?? 80)}
                                  onChange={(e) => updateSelectedNode({ properties: { ...(selectedNode.data.properties ?? {}), container_port: parseInt(e.target.value) || 80 } })}
                                />
                              </div>
                            </div>

                            <div>
                              <label className="block text-[10px] font-label-caps text-on-surface-variant mb-1">ENV VARIABLES (KEY=VAL,...)</label>
                              <input
                                className="w-full bg-card-panel border border-subtle rounded-md px-3 py-1 text-xs text-on-surface focus:border-primary focus:outline-none transition-all font-mono text-[11px]"
                                type="text"
                                placeholder="NODE_ENV=production,PORT=80"
                                value={String(selectedNode.data.properties?.env_vars ?? '')}
                                onChange={(e) => updateSelectedNode({ properties: { ...(selectedNode.data.properties ?? {}), env_vars: e.target.value } })}
                              />
                            </div>
                          </div>
                        )}

                        {/* When Git Repo selected */}
                        {String(selectedNode.data.properties?.app_type ?? (selectedNode.data.properties?.git_repo ? 'git' : 'none')) === 'git' && (
                          <div className="space-y-2.5 p-2.5 rounded-lg bg-surface-container-lowest/60 border border-primary/20">
                            <div>
                              <label className="block text-[10px] font-label-caps text-on-surface-variant mb-1">GIT REPO URL (HTTPS)</label>
                              <input
                                className="w-full bg-card-panel border border-subtle rounded-md px-3 py-1.5 text-xs text-on-surface focus:border-primary focus:outline-none transition-all font-mono"
                                type="text"
                                placeholder="https://github.com/username/project.git"
                                value={String(selectedNode.data.properties?.git_repo ?? '')}
                                onChange={(e) => updateSelectedNode({ properties: { ...(selectedNode.data.properties ?? {}), git_repo: e.target.value, app_type: 'git' } })}
                              />
                            </div>

                            <div className="grid grid-cols-2 gap-2">
                              <div>
                                <label className="block text-[10px] font-label-caps text-on-surface-variant mb-1">HOST PORT</label>
                                <input
                                  className="w-full bg-card-panel border border-subtle rounded-md px-2.5 py-1 text-xs text-on-surface focus:border-primary focus:outline-none transition-all font-mono"
                                  type="number"
                                  placeholder="80"
                                  value={Number(selectedNode.data.properties?.app_port ?? 80)}
                                  onChange={(e) => updateSelectedNode({ properties: { ...(selectedNode.data.properties ?? {}), app_port: parseInt(e.target.value) || 80 } })}
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] font-label-caps text-on-surface-variant mb-1">CONTAINER PORT</label>
                                <input
                                  className="w-full bg-card-panel border border-subtle rounded-md px-2.5 py-1 text-xs text-on-surface focus:border-primary focus:outline-none transition-all font-mono"
                                  type="number"
                                  placeholder="80"
                                  value={Number(selectedNode.data.properties?.container_port ?? 80)}
                                  onChange={(e) => updateSelectedNode({ properties: { ...(selectedNode.data.properties ?? {}), container_port: parseInt(e.target.value) || 80 } })}
                                />
                              </div>
                            </div>
                            <p className="text-[10px] text-on-surface-variant leading-tight">
                              Clones repository on launch and builds Dockerfile or executes docker-compose.
                            </p>
                          </div>
                        )}

                        {/* When Custom Script selected */}
                        {selectedNode.data.properties?.app_type === 'script' && (
                          <div className="space-y-2 p-2.5 rounded-lg bg-surface-container-lowest/60 border border-primary/20">
                            <label className="block text-[10px] font-label-caps text-on-surface-variant">STARTUP SCRIPT (BASH)</label>
                            <textarea
                              rows={5}
                              className="w-full bg-card-panel border border-subtle rounded-md px-3 py-1.5 text-xs text-on-surface focus:border-primary focus:outline-none transition-all font-mono text-[11px]"
                              placeholder="#!/bin/bash&#10;sudo yum update -y&#10;..."
                              value={String(selectedNode.data.properties?.user_data ?? '')}
                              onChange={(e) => updateSelectedNode({ properties: { ...(selectedNode.data.properties ?? {}), user_data: e.target.value, app_type: 'script' } })}
                            />
                          </div>
                        )}
                      </div>
                    </>
                  )}

                  {/* Dynamic ASG Fields */}
                  {selectedNode.data.providerType === 'aws_autoscaling_group' && (
                    <>
                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <label className="block text-[10px] font-label-caps text-on-surface-variant mb-1">MIN</label>
                          <input
                            className="w-full bg-card-panel border border-subtle rounded-md px-2.5 py-1 text-xs text-on-surface font-mono"
                            type="number"
                            value={Number(selectedNode.data.properties?.min_size ?? 1)}
                            onChange={(e) => updateSelectedNode({ properties: { ...(selectedNode.data.properties ?? {}), min_size: parseInt(e.target.value) || 1 } })}
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-label-caps text-on-surface-variant mb-1">DESIRED</label>
                          <input
                            className="w-full bg-card-panel border border-subtle rounded-md px-2.5 py-1 text-xs text-on-surface font-mono"
                            type="number"
                            value={Number(selectedNode.data.properties?.desired_capacity ?? 2)}
                            onChange={(e) => updateSelectedNode({ properties: { ...(selectedNode.data.properties ?? {}), desired_capacity: parseInt(e.target.value) || 2 } })}
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-label-caps text-on-surface-variant mb-1">MAX</label>
                          <input
                            className="w-full bg-card-panel border border-subtle rounded-md px-2.5 py-1 text-xs text-on-surface font-mono"
                            type="number"
                            value={Number(selectedNode.data.properties?.max_size ?? 3)}
                            onChange={(e) => updateSelectedNode({ properties: { ...(selectedNode.data.properties ?? {}), max_size: parseInt(e.target.value) || 3 } })}
                          />
                        </div>
                      </div>

                      {/* ASG App Deployment */}
                      <div className="pt-3 border-t border-subtle space-y-3">
                        <div className="flex items-center justify-between">
                          <label className="text-[11px] font-label-caps text-primary font-semibold flex items-center gap-1.5">
                            <span className="material-symbols-outlined text-[15px]">rocket_launch</span>
                            DEPLOY CLOUD APP ON ASG
                          </label>
                          <span className="text-[9px] px-1.5 py-0.5 rounded bg-primary/10 text-primary border border-primary/20 font-mono">
                            Launch Template
                          </span>
                        </div>

                        <div>
                          <label className="block text-[10px] font-label-caps text-on-surface-variant mb-1">DEPLOYMENT SOURCE</label>
                          <select
                            className="w-full bg-card-panel border border-subtle rounded-md px-3 py-1.5 text-xs text-on-surface focus:border-primary focus:outline-none transition-all font-mono"
                            value={String(selectedNode.data.properties?.app_type ?? (selectedNode.data.properties?.docker_image ? 'docker' : selectedNode.data.properties?.git_repo ? 'git' : 'none'))}
                            onChange={(e) => updateSelectedNode({ properties: { ...(selectedNode.data.properties ?? {}), app_type: e.target.value } })}
                          >
                            <option value="none">None (Infrastructure Only)</option>
                            <option value="docker">Docker Image (Docker Hub / ECR)</option>
                            <option value="git">Git Repository (GitHub / GitLab)</option>
                          </select>
                        </div>

                        {String(selectedNode.data.properties?.app_type ?? (selectedNode.data.properties?.docker_image ? 'docker' : 'none')) === 'docker' && (
                          <div className="space-y-2.5 p-2.5 rounded-lg bg-surface-container-lowest/60 border border-primary/20">
                            <div>
                              <div className="flex justify-between items-center mb-1">
                                <label className="text-[10px] font-label-caps text-on-surface-variant">DOCKER IMAGE</label>
                                <div className="flex gap-1">
                                  {['nginx:alpine', 'httpd:alpine'].map(preset => (
                                    <button
                                      key={preset}
                                      type="button"
                                      onClick={() => updateSelectedNode({ properties: { ...(selectedNode.data.properties ?? {}), docker_image: preset, app_type: 'docker' } })}
                                      className="text-[9px] px-1.5 py-0.5 rounded bg-primary/10 hover:bg-primary/20 text-primary transition-colors cursor-pointer"
                                    >
                                      {preset.split(':')[0]}
                                    </button>
                                  ))}
                                </div>
                              </div>
                              <input
                                className="w-full bg-card-panel border border-subtle rounded-md px-3 py-1.5 text-xs text-on-surface focus:border-primary focus:outline-none transition-all font-mono"
                                type="text"
                                placeholder="e.g. nginx:alpine"
                                value={String(selectedNode.data.properties?.docker_image ?? '')}
                                onChange={(e) => updateSelectedNode({ properties: { ...(selectedNode.data.properties ?? {}), docker_image: e.target.value, app_type: 'docker' } })}
                              />
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                              <div>
                                <label className="block text-[10px] font-label-caps text-on-surface-variant mb-1">HOST PORT</label>
                                <input
                                  className="w-full bg-card-panel border border-subtle rounded-md px-2.5 py-1 text-xs text-on-surface font-mono"
                                  type="number"
                                  value={Number(selectedNode.data.properties?.app_port ?? 80)}
                                  onChange={(e) => updateSelectedNode({ properties: { ...(selectedNode.data.properties ?? {}), app_port: parseInt(e.target.value) || 80 } })}
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] font-label-caps text-on-surface-variant mb-1">CONTAINER PORT</label>
                                <input
                                  className="w-full bg-card-panel border border-subtle rounded-md px-2.5 py-1 text-xs text-on-surface font-mono"
                                  type="number"
                                  value={Number(selectedNode.data.properties?.container_port ?? 80)}
                                  onChange={(e) => updateSelectedNode({ properties: { ...(selectedNode.data.properties ?? {}), container_port: parseInt(e.target.value) || 80 } })}
                                />
                              </div>
                            </div>
                          </div>
                        )}

                        {String(selectedNode.data.properties?.app_type ?? (selectedNode.data.properties?.git_repo ? 'git' : 'none')) === 'git' && (
                          <div className="space-y-2 p-2.5 rounded-lg bg-surface-container-lowest/60 border border-primary/20">
                            <label className="block text-[10px] font-label-caps text-on-surface-variant mb-1">GIT REPO URL</label>
                            <input
                              className="w-full bg-card-panel border border-subtle rounded-md px-3 py-1.5 text-xs text-on-surface focus:border-primary focus:outline-none transition-all font-mono"
                              type="text"
                              placeholder="https://github.com/username/project.git"
                              value={String(selectedNode.data.properties?.git_repo ?? '')}
                              onChange={(e) => updateSelectedNode({ properties: { ...(selectedNode.data.properties ?? {}), git_repo: e.target.value, app_type: 'git' } })}
                            />
                          </div>
                        )}
                      </div>
                    </>
                  )}

                  {/* Dynamic Lambda Fields */}
                  {selectedNode.data.providerType === 'aws_lambda_function' && (
                    <>
                      <div>
                        <label className="block text-[11px] font-label-caps text-on-surface-variant mb-1">RUNTIME</label>
                        <select
                          className="w-full bg-card-panel border border-subtle rounded-md px-3 py-1.5 text-xs text-on-surface focus:border-primary focus:outline-none transition-all font-mono"
                          value={String(selectedNode.data.properties?.runtime ?? 'python3.12')}
                          onChange={(e) => updateSelectedNode({ properties: { ...(selectedNode.data.properties ?? {}), runtime: e.target.value } })}
                        >
                          <option value="python3.12">Python 3.12</option>
                          <option value="python3.11">Python 3.11</option>
                          <option value="nodejs20.x">Node.js 20.x</option>
                          <option value="nodejs18.x">Node.js 18.x</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-label-caps text-on-surface-variant mb-1">HANDLER</label>
                        <input
                          className="w-full bg-card-panel border border-subtle rounded-md px-3 py-1.5 text-xs text-on-surface focus:border-primary focus:outline-none transition-all font-mono"
                          type="text"
                          value={String(selectedNode.data.properties?.handler ?? 'lambda_function.lambda_handler')}
                          onChange={(e) => updateSelectedNode({ properties: { ...(selectedNode.data.properties ?? {}), handler: e.target.value } })}
                        />
                      </div>

                      {/* Serverless App Deployment */}
                      <div className="pt-3 border-t border-subtle space-y-3">
                        <div className="flex items-center justify-between">
                          <label className="text-[11px] font-label-caps text-primary font-semibold flex items-center gap-1.5">
                            <span className="material-symbols-outlined text-[15px]">bolt</span>
                            SERVERLESS APP DEPLOYMENT
                          </label>
                          <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-mono">
                            HTTP URL
                          </span>
                        </div>

                        <div className="p-2.5 rounded-lg bg-surface-container-lowest/60 border border-primary/20 space-y-2.5">
                          <div className="flex items-center justify-between">
                            <span className="text-xs text-on-surface font-medium">Public Function URL</span>
                            <input
                              type="checkbox"
                              checked={Boolean(selectedNode.data.properties?.enable_function_url ?? true)}
                              onChange={(e) => updateSelectedNode({ properties: { ...(selectedNode.data.properties ?? {}), enable_function_url: e.target.checked } })}
                              className="accent-primary w-4 h-4 rounded cursor-pointer"
                            />
                          </div>
                          <p className="text-[10px] text-on-surface-variant leading-tight">
                            Generates an HTTPS endpoint reachable directly from web browsers with CORS enabled.
                          </p>

                          <div>
                            <label className="block text-[10px] font-label-caps text-on-surface-variant mb-1">CONTAINER IMAGE (OPTIONAL)</label>
                            <input
                              className="w-full bg-card-panel border border-subtle rounded-md px-3 py-1.5 text-xs text-on-surface focus:border-primary focus:outline-none transition-all font-mono text-[11px]"
                              type="text"
                              placeholder="e.g. 123456789012.dkr.ecr.region.amazonaws.com/api:v1"
                              value={String(selectedNode.data.properties?.image_uri ?? '')}
                              onChange={(e) => updateSelectedNode({ properties: { ...(selectedNode.data.properties ?? {}), image_uri: e.target.value } })}
                            />
                          </div>
                        </div>
                      </div>
                    </>
                  )}

                  {/* Dynamic S3 Bucket Fields */}
                  {selectedNode.data.providerType === 'aws_s3_bucket' && (
                    <>
                      <div>
                        <label className="block text-[11px] font-label-caps text-on-surface-variant mb-1">CUSTOM BUCKET NAME (OPTIONAL)</label>
                        <input
                          className="w-full bg-card-panel border border-subtle rounded-md px-3 py-1.5 text-xs text-on-surface focus:border-primary focus:outline-none transition-all font-mono"
                          type="text"
                          placeholder="my-app-unique-bucket-name"
                          value={String(selectedNode.data.properties?.bucket ?? '')}
                          onChange={(e) => updateSelectedNode({ properties: { ...(selectedNode.data.properties ?? {}), bucket: e.target.value } })}
                        />
                      </div>

                      {/* Static Web App Hosting */}
                      <div className="pt-3 border-t border-subtle space-y-3">
                        <div className="flex items-center justify-between">
                          <label className="text-[11px] font-label-caps text-primary font-semibold flex items-center gap-1.5">
                            <span className="material-symbols-outlined text-[15px]">public</span>
                            STATIC WEB APP / SPA HOSTING
                          </label>
                          <span className="text-[9px] px-1.5 py-0.5 rounded bg-primary/10 text-primary border border-primary/20 font-mono">
                            React / Vue / HTML
                          </span>
                        </div>

                        <div className="p-2.5 rounded-lg bg-surface-container-lowest/60 border border-primary/20 space-y-2.5">
                          <div className="flex items-center justify-between">
                            <span className="text-xs text-on-surface font-medium">Enable Static Web Hosting</span>
                            <input
                              type="checkbox"
                              checked={Boolean(selectedNode.data.properties?.website_hosting ?? false)}
                              onChange={(e) => updateSelectedNode({ properties: { ...(selectedNode.data.properties ?? {}), website_hosting: e.target.checked } })}
                              className="accent-primary w-4 h-4 rounded cursor-pointer"
                            />
                          </div>

                          {Boolean(selectedNode.data.properties?.website_hosting) && (
                            <>
                              <div>
                                <label className="block text-[10px] font-label-caps text-on-surface-variant mb-1">APP FRAMEWORK PRESET</label>
                                <div className="grid grid-cols-3 gap-1 mb-2">
                                  {['React / Vite', 'Next.js Export', 'Static HTML'].map((framework) => (
                                    <button
                                      key={framework}
                                      type="button"
                                      onClick={() => updateSelectedNode({ properties: { ...(selectedNode.data.properties ?? {}), index_document: 'index.html', framework } })}
                                      className="text-[9px] py-1 px-1 rounded bg-card-panel border border-subtle hover:border-primary text-on-surface transition-all text-center"
                                    >
                                      {framework}
                                    </button>
                                  ))}
                                </div>
                              </div>
                              <div className="grid grid-cols-2 gap-2">
                                <div>
                                  <label className="block text-[10px] font-label-caps text-on-surface-variant mb-1">INDEX DOCUMENT</label>
                                  <input
                                    className="w-full bg-card-panel border border-subtle rounded-md px-2.5 py-1 text-xs text-on-surface font-mono"
                                    type="text"
                                    value={String(selectedNode.data.properties?.index_document ?? 'index.html')}
                                    onChange={(e) => updateSelectedNode({ properties: { ...(selectedNode.data.properties ?? {}), index_document: e.target.value } })}
                                  />
                                </div>
                                <div>
                                  <label className="block text-[10px] font-label-caps text-on-surface-variant mb-1">ERROR DOCUMENT</label>
                                  <input
                                    className="w-full bg-card-panel border border-subtle rounded-md px-2.5 py-1 text-xs text-on-surface font-mono"
                                    type="text"
                                    value={String(selectedNode.data.properties?.error_document ?? 'index.html')}
                                    onChange={(e) => updateSelectedNode({ properties: { ...(selectedNode.data.properties ?? {}), error_document: e.target.value } })}
                                  />
                                </div>
                              </div>
                              <p className="text-[10px] text-on-surface-variant leading-tight">
                                Live website URL will be provisioned automatically on apply.
                              </p>
                            </>
                          )}
                        </div>
                      </div>
                    </>
                  )}

                  {/* Dynamic Load Balancer Fields */}
                  {selectedNode.data.providerType === 'aws_lb' && (
                    <>
                      <div>
                        <label className="block text-[11px] font-label-caps text-on-surface-variant mb-1">BALANCER TYPE</label>
                        <select
                          className="w-full bg-card-panel border border-subtle rounded-md px-3 py-1.5 text-xs text-on-surface focus:border-primary focus:outline-none transition-all"
                          value={String(selectedNode.data.properties?.load_balancer_type ?? 'application')}
                          onChange={(e) => updateSelectedNode({ properties: { ...(selectedNode.data.properties ?? {}), load_balancer_type: e.target.value } })}
                        >
                          <option value="application">Application (HTTP / HTTPS)</option>
                          <option value="network">Network (TCP / UDP)</option>
                        </select>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] font-label-caps text-on-surface-variant mb-1">LISTENER PORT</label>
                          <input
                            className="w-full bg-card-panel border border-subtle rounded-md px-3 py-1.5 text-xs text-on-surface focus:border-primary focus:outline-none transition-all font-mono"
                            type="number"
                            placeholder="80"
                            value={String(selectedNode.data.properties?.port ?? 80)}
                            onChange={(e) => updateSelectedNode({ properties: { ...(selectedNode.data.properties ?? {}), port: Number(e.target.value) || 80 } })}
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-label-caps text-on-surface-variant mb-1">PROTOCOL</label>
                          <select
                            className="w-full bg-card-panel border border-subtle rounded-md px-3 py-1.5 text-xs text-on-surface focus:border-primary focus:outline-none transition-all"
                            value={String(selectedNode.data.properties?.protocol ?? (selectedNode.data.properties?.port === 443 ? 'HTTPS' : 'HTTP'))}
                            onChange={(e) => updateSelectedNode({ properties: { ...(selectedNode.data.properties ?? {}), protocol: e.target.value } })}
                          >
                            <option value="HTTP">HTTP</option>
                            <option value="HTTPS">HTTPS</option>
                            <option value="TCP">TCP</option>
                          </select>
                        </div>
                      </div>
                      <div>
                        <label className="block text-[11px] font-label-caps text-on-surface-variant mb-1">HEALTH CHECK PATH</label>
                        <input
                          className="w-full bg-card-panel border border-subtle rounded-md px-3 py-1.5 text-xs text-on-surface focus:border-primary focus:outline-none transition-all font-mono"
                          type="text"
                          placeholder="/health or /"
                          value={String(selectedNode.data.properties?.health_check_path ?? '/health')}
                          onChange={(e) => updateSelectedNode({ properties: { ...(selectedNode.data.properties ?? {}), health_check_path: e.target.value } })}
                        />
                      </div>
                    </>
                  )}

                  {/* Dynamic RDS Fields */}
                  {selectedNode.data.providerType === 'aws_rds_instance' && (
                    <>
                      <div>
                        <label className="block text-[11px] font-label-caps text-on-surface-variant mb-1">DATABASE ENGINE</label>
                        <select
                          className="w-full bg-card-panel border border-subtle rounded-md px-3 py-1.5 text-xs text-on-surface focus:border-primary focus:outline-none transition-all"
                          value={String(selectedNode.data.properties?.engine ?? 'postgres')}
                          onChange={(e) => updateSelectedNode({ properties: { ...(selectedNode.data.properties ?? {}), engine: e.target.value } })}
                        >
                          <option value="postgres">PostgreSQL 16</option>
                          <option value="mysql">MySQL 8.0</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-label-caps text-on-surface-variant mb-1">APP DATABASE NAME</label>
                        <input
                          className="w-full bg-card-panel border border-subtle rounded-md px-3 py-1.5 text-xs text-on-surface focus:border-primary focus:outline-none transition-all font-mono"
                          type="text"
                          placeholder="app_production"
                          value={String(selectedNode.data.properties?.db_name ?? 'app_production')}
                          onChange={(e) => updateSelectedNode({ properties: { ...(selectedNode.data.properties ?? {}), db_name: e.target.value } })}
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-label-caps text-on-surface-variant mb-1">STORAGE (GB)</label>
                        <input
                          className="w-full bg-card-panel border border-subtle rounded-md px-3 py-1.5 text-xs text-on-surface focus:border-primary focus:outline-none transition-all font-mono"
                          type="number"
                          value={Number(selectedNode.data.properties?.allocated_storage ?? 20)}
                          onChange={(e) => updateSelectedNode({ properties: { ...(selectedNode.data.properties ?? {}), allocated_storage: parseInt(e.target.value) || 20 } })}
                        />
                      </div>
                    </>
                  )}
                </div>
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center p-6 text-center opacity-60">
                  <span className="material-symbols-outlined text-[48px] mb-3 text-on-surface-variant font-light">near_me</span>
                  <h3 className="font-medium text-[13px] text-on-surface mb-1">No Resource Selected</h3>
                  <p className="text-[11px] text-on-surface-variant">Click on a resource on the canvas to view and edit its configuration properties.</p>
                </div>
              )}

              {/* Saved Architectures */}
              <div className="p-4 border-t border-subtle space-y-2">
                <div className="font-label-caps text-[11px] text-on-surface-variant mb-2">SAVED ARCHITECTURES ({architectures.length})</div>
                {architectures.map((arch) => (
                  <div key={arch.id} className="p-2.5 rounded bg-card-panel border border-subtle flex justify-between items-center group hover:border-border-active transition-all">
                    <div className="min-w-0 flex-1 pr-2">
                      <div className="text-xs text-on-surface font-medium truncate">{arch.name}</div>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => handleLoad(arch.id)}
                        className="px-2 py-0.5 rounded bg-primary/10 text-primary border border-primary/20 text-[10px] font-mono hover:bg-primary/20 transition-all cursor-pointer"
                      >Load</button>
                      <button
                        onClick={() => handleDeleteArchitecture(arch.id, arch.name)}
                        className="p-1 text-on-surface-variant hover:text-danger-ruby transition-colors cursor-pointer text-xs"
                      >✕</button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </aside>
        )}
      </div>

      {/* MODALS */}
      {/* 1. New Architecture Modal */}
      {isNewArchModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-[#0D111A] border border-subtle rounded-2xl w-full max-w-md p-6 shadow-2xl relative animate-in fade-in zoom-in-95 duration-200">
            <div className="flex justify-between items-center mb-5 pb-3 border-b border-subtle">
              <div className="flex items-center gap-2.5">
                <span className="material-symbols-outlined text-primary text-[22px]">rocket_launch</span>
                <h3 className="font-headline-md text-base text-on-surface font-semibold">Create New Architecture</h3>
              </div>
              <button onClick={() => setIsNewArchModalOpen(false)} className="text-on-surface-variant hover:text-on-surface text-xs cursor-pointer">✕</button>
            </div>
            <form onSubmit={handleCreateNewArchitecture} className="space-y-4">
              <div>
                <label className="block font-label-caps text-xs text-on-surface-variant mb-1.5">ARCHITECTURE NAME</label>
                <input
                  type="text"
                  required
                  autoFocus
                  placeholder="e.g. prod-payment-gateway-v1"
                  value={newArchName}
                  onChange={(e) => setNewArchName(e.target.value)}
                  className="w-full bg-card-panel border border-subtle rounded-lg px-3 py-2 text-on-surface text-xs focus:border-primary focus:outline-none transition-all font-mono"
                />
              </div>
              <div>
                <label className="block font-label-caps text-xs text-on-surface-variant mb-1.5">TEMPLATE PRESET</label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'blank', label: 'Blank Canvas', icon: 'crop_free' },
                    { id: 'basic', label: 'Web Server', icon: 'dns' },
                    { id: '3tier', label: '3-Tier Stack', icon: 'layers' },
                  ].map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => setNewArchTemplate(tpl.id as any)}
                      className={`p-3 rounded-xl border text-center flex flex-col items-center gap-1.5 transition-all cursor-pointer ${
                        newArchTemplate === tpl.id
                          ? 'border-primary bg-primary/15 text-primary shadow-[0_0_15px_rgba(0,240,255,0.2)]'
                          : 'border-subtle bg-card-panel text-on-surface-variant hover:bg-surface-container'
                      }`}
                    >
                      <span className="material-symbols-outlined text-[20px]">{tpl.icon}</span>
                      <span className="text-[11px] font-semibold">{tpl.label}</span>
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-subtle">
                <button
                  type="button"
                  onClick={() => setIsNewArchModalOpen(false)}
                  className="px-3 py-1.5 rounded-md bg-surface-container text-on-surface-variant text-xs hover:text-on-surface"
                >Cancel</button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-md bg-primary text-sidebar text-xs font-bold hover:bg-primary/90 shadow-[0_0_10px_rgba(0,240,255,0.3)]"
                >Create & Start</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 2. Shortcuts Modal */}
      {showShortcuts && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4" onClick={() => setShowShortcuts(false)}>
          <div className="bg-[#0D111A] border border-subtle rounded-2xl w-full max-w-sm p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-subtle">
              <div className="flex items-center gap-2 text-primary">
                <span className="material-symbols-outlined text-[20px]">keyboard</span>
                <h3 className="font-semibold text-sm text-on-surface">Keyboard Shortcuts</h3>
              </div>
              <button onClick={() => setShowShortcuts(false)} className="text-on-surface-variant text-xs hover:text-on-surface">✕</button>
            </div>
            <div className="space-y-2">
              {[
                { keys: ['Ctrl', 'Z'], action: 'Undo last action' },
                { keys: ['Ctrl', 'Y'], action: 'Redo action' },
                { keys: ['Ctrl', 'S'], action: 'Save architecture' },
                { keys: ['Delete'], action: 'Delete selected node' },
                { keys: ['Esc'], action: 'Deselect / close modal' },
                { keys: ['?'], action: 'Open shortcuts' },
                { keys: ['Dbl-Click', 'Tab'], action: 'Rename architecture' },
              ].map(({ keys, action }) => (
                <div key={action} className="flex items-center justify-between py-1.5 border-b border-subtle last:border-0 text-xs">
                  <span className="text-on-surface-variant">{action}</span>
                  <div className="flex items-center gap-1">
                    {keys.map((k) => (
                      <kbd key={k} className="px-1.5 py-0.5 rounded bg-surface-container border border-subtle text-[10px] font-mono text-on-surface">{k}</kbd>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 3. Deployment Panel Modal */}
      {isDeployOpen && (
        <DeploymentPanel
          architectureId={lastSavedId ?? 1}
          architectureName={projectName || 'Cloud Architecture'}
          isValid={!validationResult || validationResult.error_count === 0}
          onClose={() => setIsDeployOpen(false)}
        />
      )}
    </div>
  );
}

export default App;
