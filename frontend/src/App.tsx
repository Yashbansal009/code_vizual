import { useEffect, useMemo, useState } from 'react';
import ReactFlow, { Background, Controls, MiniMap, addEdge, useEdgesState, useNodesState } from 'reactflow';
import 'reactflow/dist/style.css';
import { ArchitectureService } from './services/api';
import { ResourceNode } from './components/ResourceNode';
import { useDesignerStore } from './store/designerStore';
import { Architecture, ResourceNodeData } from './types';

const nodeTypes = { resourceNode: ResourceNode };

type ResourceOption = {
  id: string;
  label: string;
  type: string;
  providerType: string;
};

function App() {
  const { provider, region, setProvider, setRegion, reset } = useDesignerStore();
  const [nodes, setNodes, onNodesChange] = useNodesState([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState([]);
  const [projectName, setProjectName] = useState('phase1-project');
  const [status, setStatus] = useState('Ready');
  const [architectures, setArchitectures] = useState<any[]>([]);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  useEffect(() => {
    ArchitectureService.list().then(setArchitectures).catch(() => setStatus('Unable to load saved projects'));
  }, []);

  const resourceOptions = useMemo<ResourceOption[]>(
    () => [
      { id: 'vpc', label: 'VPC', type: 'network', providerType: 'aws_vpc' },
      { id: 'subnet', label: 'Subnet', type: 'network', providerType: 'aws_subnet' },
      { id: 'ec2', label: 'EC2', type: 'compute', providerType: 'aws_instance' },
      { id: 'sg', label: 'Security Group', type: 'security', providerType: 'aws_security_group' },
      { id: 'lb', label: 'Load Balancer', type: 'load_balancer', providerType: 'aws_lb' },
      { id: 'rds', label: 'RDS', type: 'database', providerType: 'aws_rds_instance' },
      { id: 's3', label: 'S3', type: 'storage', providerType: 'aws_s3_bucket' },
      { id: 'iam', label: 'IAM Role', type: 'identity', providerType: 'aws_iam_role' },
      { id: 'asg', label: 'Auto Scaling', type: 'scaling', providerType: 'aws_autoscaling_group' },
      { id: 'cw', label: 'CloudWatch', type: 'monitoring', providerType: 'aws_cloudwatch' },
    ],
    []
  );

  const addResource = (resource: ResourceOption) => {
    const newNode = {
      id: `${resource.id}-${Date.now()}`,
      type: 'resourceNode',
      position: { x: 100 + nodes.length * 40, y: 100 + nodes.length * 40 },
      data: {
        label: resource.label,
        type: resource.type,
        providerType: resource.providerType,
        properties: {},
        onDelete: () => setNodes((current) => current.filter((node) => node.id !== newNode.id)),
      } as ResourceNodeData,
    };
    setNodes((current) => [...current, newNode]);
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
        properties: {},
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
      setStatus('Saved successfully');
      const saved = await ArchitectureService.list();
      setArchitectures(saved);
    } catch {
      setStatus('Failed to save');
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
          animated: false,
        }))
      );
      setProvider(architecture.provider);
      setRegion(architecture.region);
      setStatus(`Loaded project ${id}`);
    } catch {
      setStatus('Failed to load');
    }
  };

  const selectedNode = nodes.find((node) => node.id === selectedNodeId);

  const updateSelectedNode = (updates: Partial<ResourceNodeData>) => {
    if (!selectedNodeId) {
      return;
    }
    setNodes((current) =>
      current.map((node) =>
        node.id === selectedNodeId
          ? { ...node, data: { ...node.data, ...updates } }
          : node
      )
    );
  };

  return (
    <div style={{ minHeight: '100vh', background: '#f5f7fb', padding: 24 }}>
      <h1 style={{ marginBottom: 16 }}>AI-Assisted Visual Cloud Infrastructure Designer</h1>
      <p style={{ marginBottom: 24 }}>Phase 1 foundation with provider-aware architecture and save/load support.</p>

      <div style={{ display: 'flex', gap: 12, marginBottom: 16, flexWrap: 'wrap' }}>
        <label>
          Project name
          <input value={projectName} onChange={(e) => setProjectName(e.target.value)} style={{ display: 'block', marginTop: 4 }} />
        </label>
        <label>
          Provider
          <select value={provider} onChange={(e) => setProvider(e.target.value)} style={{ display: 'block', marginTop: 4 }}>
            <option value="aws">AWS</option>
          </select>
        </label>
        <label>
          Region
          <select value={region} onChange={(e) => setRegion(e.target.value)} style={{ display: 'block', marginTop: 4 }}>
            <option value="ap-south-1">ap-south-1</option>
            <option value="us-east-1">us-east-1</option>
            <option value="eu-west-1">eu-west-1</option>
          </select>
        </label>
        <button onClick={handleSave}>Save architecture</button>
        <button onClick={() => reset()}>Reset canvas</button>
      </div>

      <div style={{ display: 'flex', gap: 16, marginBottom: 16 }}>
        <div>
          <h3>Resource palette</h3>
          {resourceOptions.map((resource) => (
            <button key={resource.id} onClick={() => addResource(resource)} style={{ display: 'block', marginBottom: 8 }}>
              Add {resource.label}
            </button>
          ))}
        </div>
        <div style={{ flex: 1 }}>
          <div style={{ height: 560, border: '1px solid #d1d5db', background: '#fff', borderRadius: 12 }}>
            <ReactFlow
              nodes={nodes}
              edges={edges}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onConnect={(params) => setEdges((current) => addEdge(params, current))}
              onNodeClick={(_, node) => setSelectedNodeId(node.id)}
              onPaneClick={() => setSelectedNodeId(null)}
              nodeTypes={nodeTypes}
              fitView
            >
              <MiniMap />
              <Controls />
              <Background />
            </ReactFlow>
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start', marginTop: 16 }}>
        <div style={{ flex: 1 }}>
          <strong>Status:</strong> {status}
        </div>
        <div style={{ width: 280, padding: 12, border: '1px solid #d1d5db', borderRadius: 8, background: '#fff' }}>
          <h3 style={{ marginTop: 0 }}>Edit selected resource</h3>
          {selectedNode ? (
            <>
              <label style={{ display: 'block', marginBottom: 8 }}>
                Name
                <input
                  value={selectedNode.data.label}
                  onChange={(e) => updateSelectedNode({ label: e.target.value })}
                  style={{ display: 'block', width: '100%', marginTop: 4 }}
                />
              </label>
              <label style={{ display: 'block', marginBottom: 8 }}>
                Instance type
                <input
                  value={String(selectedNode.data.properties.instance_type ?? '')}
                  onChange={(e) =>
                    updateSelectedNode({
                      properties: {
                        ...(selectedNode.data.properties ?? {}),
                        instance_type: e.target.value,
                      },
                    })
                  }
                  style={{ display: 'block', width: '100%', marginTop: 4 }}
                />
              </label>
              <label style={{ display: 'block' }}>
                Description
                <input
                  value={String(selectedNode.data.properties.description ?? '')}
                  onChange={(e) =>
                    updateSelectedNode({
                      properties: {
                        ...(selectedNode.data.properties ?? {}),
                        description: e.target.value,
                      },
                    })
                  }
                  style={{ display: 'block', width: '100%', marginTop: 4 }}
                />
              </label>
            </>
          ) : (
            <span>Select a resource to edit its properties.</span>
          )}
        </div>
      </div>
      <div style={{ marginTop: 12 }}>
        <h3>Saved architectures</h3>
        <ul>
          {architectures.map((entry) => (
            <li key={entry.id}>
              {entry.name} ({entry.id}) <button onClick={() => handleLoad(entry.id)}>Load</button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export default App;
