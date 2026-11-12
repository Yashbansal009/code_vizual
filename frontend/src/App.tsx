import { useState, useCallback, useMemo, useEffect, useRef } from 'react';
import type { ResourceNode, Connection, ResourceKind, StarterTemplateId, Project } from '@/types';
import { RESOURCE_CATALOG } from '@/data/resourceCatalog';
import { useWorkspace, genNodeId } from '@/hooks/useWorkspace';
import { buildTemplate } from '@/data/templates';
import { Canvas } from '@/components/Canvas';
import { ResourcePalette } from '@/components/ResourcePalette';
import { PropertiesPanel } from '@/components/PropertiesPanel';
import { AnalysisPanel } from '@/components/AnalysisPanel';
import { CodePanel } from '@/components/CodePanel';
import { AIAssistant, type AIStatus } from '@/components/AIAssistant';
import { DeployModal } from '@/components/DeployModal';
import { StatusBar, type StatusMessage } from '@/components/StatusBar';
import { ResizablePanel } from '@/components/ResizablePanel';
import { WorkspaceTabs } from '@/components/WorkspaceTabs';
import { Minimap } from '@/components/Minimap';
import { NewArchitectureModal } from '@/components/NewArchitectureModal';
import { CostWidget } from '@/components/CostWidget';
import { calculateCost, validateArchitecture, runSecurityScan } from '@/lib/analysis';
import { generateTerraform } from '@/lib/terraform';
import { parseToGraph } from '@/lib/aiParser';
import { ArchitectureService } from '@/lib/architectureService';
import {
  Cloud, Code2, BarChart3, Rocket, Sparkles, Trash2,
  Map as MapIcon, Plus, Save, Check,
} from 'lucide-react';

function defaultConfig(kind: ResourceKind): Record<string, string | number | boolean> {
  const config: Record<string, string | number | boolean> = {};
  for (const f of RESOURCE_CATALOG[kind].configFields) config[f.key] = f.default;
  return config;
}

type ViewMode = 'design' | 'code' | 'analysis';
import { AWS_REGIONS, AWS_REGION_GROUPS } from '@/data/regions';

export default function App() {
  const ws = useWorkspace();
  const [view, setView] = useState<ViewMode>('design');
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedConnId, setSelectedConnId] = useState<string | null>(null);
  const [deployOpen, setDeployOpen] = useState(false);
  const [newArchOpen, setNewArchOpen] = useState(false);
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [rightCollapsed, setRightCollapsed] = useState(false);
  const [showMinimap, setShowMinimap] = useState(true);
  const [showAI, setShowAI] = useState(true);
  const [costExpanded, setCostExpanded] = useState(false);
  const [pendingGraph, setPendingGraph] = useState<{ nodes: ResourceNode[]; connections: Connection[] } | null>(null);
  const [isAIGenerating, setIsAIGenerating] = useState(false);
  const [aiExplanation, setAiExplanation] = useState<string | null>(null);
  const [aiWarnings, setAiWarnings] = useState<string[]>([]);
  const [aiStatus, setAiStatus] = useState<AIStatus | null>(null);
  const [statusMsg, setStatusMsg] = useState<StatusMessage | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [savedRecently, setSavedRecently] = useState(false);
  const [debouncedNodes, setDebouncedNodes] = useState<ResourceNode[]>([]);
  const [debouncedConns, setDebouncedConns] = useState<Connection[]>([]);
  const statusIdRef = useRef(0);

  const nodes = ws.active?.nodes ?? [];
  const connections = ws.active?.connections ?? [];

  // Debounce validation
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedNodes(nodes);
      setDebouncedConns(connections);
    }, 300);
    return () => clearTimeout(t);
  }, [nodes, connections]);

  const flashStatus = useCallback((text: string, type: StatusMessage['type'] = 'info') => {
    statusIdRef.current += 1;
    setStatusMsg({ id: statusIdRef.current, text, type });
  }, []);

  // Clear selection when switching projects
  useEffect(() => {
    setSelectedNodeId(null);
    setSelectedConnId(null);
    setPendingGraph(null);
  }, [ws.activeId]);

  // Add resource by click (auto-offset position)
  const addResourceClick = useCallback((kind: ResourceKind) => {
    const meta = RESOURCE_CATALOG[kind];
    const id = genNodeId();
    const count = nodes.filter((n) => n.kind === kind).length + 1;
    const node: ResourceNode = {
      id,
      kind,
      name: count > 1 ? `${meta.label} ${count}` : meta.label,
      position: { x: 120 + Math.random() * 200, y: 100 + Math.random() * 120 },
      config: defaultConfig(kind),
    };
    ws.addNode(node);
    setSelectedNodeId(id);
    flashStatus(`Added ${meta.label}`, 'success');
  }, [nodes, ws, flashStatus]);

  // Add resource by drag-drop at exact position
  const addResourceDrop = useCallback((kind: ResourceKind, x: number, y: number) => {
    const meta = RESOURCE_CATALOG[kind];
    const id = genNodeId();
    const count = nodes.filter((n) => n.kind === kind).length + 1;
    const node: ResourceNode = {
      id,
      kind,
      name: count > 1 ? `${meta.label} ${count}` : meta.label,
      position: { x, y },
      config: defaultConfig(kind),
    };
    ws.addNode(node);
    setSelectedNodeId(id);
    flashStatus(`Placed ${meta.label}`, 'success');
  }, [nodes, ws, flashStatus]);

  const handleDeleteNode = useCallback((id: string) => {
    ws.deleteNode(id);
    setSelectedNodeId((prev) => (prev === id ? null : prev));
    flashStatus('Resource deleted', 'info');
  }, [ws, flashStatus]);

  const handleDeleteConnection = useCallback((id: string) => {
    ws.deleteConnection(id);
    setSelectedConnId((prev) => (prev === id ? null : prev));
    flashStatus('Connection deleted', 'info');
  }, [ws, flashStatus]);

  const handleCreateConnection = useCallback((from: string, to: string) => {
    ws.addConnection(from, to);
    flashStatus('Connection created', 'success');
  }, [ws, flashStatus]);

  const handleReconnect = useCallback((connId: string, from: string, to: string) => {
    ws.reconnectEdge(connId, from, to);
    flashStatus('Connection reconnected', 'success');
  }, [ws, flashStatus]);

  const handleClear = useCallback(() => {
    ws.clearCanvas();
    setSelectedNodeId(null);
    setSelectedConnId(null);
    flashStatus('Canvas cleared', 'info');
  }, [ws, flashStatus]);

  const refreshAIStatus = useCallback(async () => {
    try {
      const status = await ArchitectureService.getAIStatus();
      setAiStatus(status);
    } catch {
      setAiStatus({ available: false, message: 'Backend service unreachable' });
    }
  }, []);

  useEffect(() => {
    refreshAIStatus();
  }, [refreshAIStatus]);

  // Generate a visual proposal from the description; Ollama is optional.
  const handleAIGenerate = useCallback(async (prompt: string) => {
    setIsAIGenerating(true);
    setAiExplanation(null);
    setAiWarnings([]);
    flashStatus(aiStatus?.available === false ? 'Generating architecture locally...' : 'Generating architecture...', 'info');

    try {
      const region = ws.active?.region || 'ap-south-1';
      if (aiStatus?.available !== false) {
        const aiResult = await ArchitectureService.generateArchitectureWithAI(prompt, region);
        if (aiResult.success && aiResult.nodes.length > 0) {
          setPendingGraph({ nodes: aiResult.nodes, connections: aiResult.connections });
          setAiExplanation(aiResult.explanation || null);
          setAiWarnings(aiResult.warnings || []);
          flashStatus(`Generated ${aiResult.nodes.length} resources — review and accept to add them`, 'success');
          return true;
        }
      }

      const graph = parseToGraph(prompt, { x: 80, y: 80 });
      if (graph.nodes.length === 0) {
        flashStatus('No architecture components recognized. Try describing a web app, database, load balancer, or static website.', 'error');
        return false;
      }
      setPendingGraph(graph);
      setAiExplanation('Generated locally from your description. Review the proposed resources and connections before accepting.');
      flashStatus(`Generated ${graph.nodes.length} resources locally — review and accept to add them`, 'success');
      return true;
    } catch {
      const graph = parseToGraph(prompt, { x: 80, y: 80 });
      if (graph.nodes.length > 0) {
        setPendingGraph(graph);
        setAiExplanation('Generated locally from your description. Review the proposed resources and connections before accepting.');
        flashStatus(`Generated ${graph.nodes.length} resources locally — review and accept to add them`, 'success');
        return true;
      } else {
        flashStatus('No architecture components recognized. Try describing a web app, database, load balancer, or static website.', 'error');
        return false;
      }
    } finally {
      setIsAIGenerating(false);
    }
  }, [aiStatus?.available, ws.active?.region, flashStatus]);

  const handleAIAccept = useCallback(() => {
    if (!pendingGraph) return;
    ws.loadGraph(pendingGraph.nodes, pendingGraph.connections);
    setSelectedNodeId(null);
    setPendingGraph(null);
    setView('design');
    flashStatus('AI architecture applied to canvas', 'success');
  }, [pendingGraph, ws, flashStatus]);

  const handleAIReject = useCallback(() => {
    setPendingGraph(null);
    flashStatus('AI architecture rejected', 'info');
  }, [flashStatus]);

  // New architecture from template
  const handleNewArch = useCallback((templateId: StarterTemplateId, name: string) => {
    const tpl = buildTemplate(templateId);
    ws.newProject(tpl, name);
    flashStatus(`Created "${name}"`, 'success');
  }, [ws, flashStatus]);

  // Save
  const handleSave = useCallback(async () => {
    setIsSaving(true);
    flashStatus('Saving architecture...', 'info');
    try {
      await ws.saveToSupabase();
      flashStatus('Architecture saved successfully', 'success');
      setSavedRecently(true);
      setTimeout(() => setSavedRecently(false), 2000);
    } catch {
      flashStatus('Saved locally (offline)', 'success');
      setSavedRecently(true);
      setTimeout(() => setSavedRecently(false), 2000);
    } finally {
      setIsSaving(false);
    }
  }, [ws, flashStatus]);

  // Keyboard shortcuts
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const typing = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT';

      if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !e.shiftKey) {
        e.preventDefault();
        ws.undo();
        flashStatus('Undo', 'info');
      } else if ((e.ctrlKey || e.metaKey) && (e.key === 'y' || (e.shiftKey && e.key === 'Z'))) {
        e.preventDefault();
        ws.redo();
        flashStatus('Redo', 'info');
      } else if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault();
        handleSave();
      } else if (e.key === 'Escape') {
        setNewArchOpen(false);
        setDeployOpen(false);
        setPendingGraph(null);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [ws, handleSave, flashStatus]);

  // Computed values (debounced for validation, live for cost/code)
  const { lines: costLines, total: totalCost, pricingRegion } = useMemo(
    () => calculateCost(nodes, connections, ws.active?.region || 'us-east-1'),
    [nodes, connections, ws.active?.region]
  );
  const issues = useMemo(() => validateArchitecture(debouncedNodes, debouncedConns), [debouncedNodes, debouncedConns]);
  const findings = useMemo(() => runSecurityScan(debouncedNodes), [debouncedNodes]);
  const tfCode = useMemo(() => generateTerraform(nodes, connections), [nodes, connections]);
  const errorCount = issues.filter((i) => i.severity === 'error').length;
  const selectedNode = nodes.find((n) => n.id === selectedNodeId) ?? null;

  if (!ws.loaded) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-slate-950 text-slate-500">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-sky-500/20 flex items-center justify-center animate-pulse">
            <Cloud className="w-6 h-6 text-sky-400" />
          </div>
          <p className="text-sm">Loading workspace...</p>
        </div>
      </div>
    );
  }

  const projectsAsType: Project[] = ws.projects.map((p) => ({
    id: p.id, name: p.name, nodes: p.nodes, connections: p.connections,
    provider: p.provider, region: p.region,
  }));

  const canvasProps = {
    nodes,
    connections,
    selectedNodeId,
    selectedConnectionId: selectedConnId,
    onSelectNode: setSelectedNodeId,
    onSelectConnection: setSelectedConnId,
    onMoveNode: ws.moveNode,
    onDeleteNode: handleDeleteNode,
    onDeleteConnection: handleDeleteConnection,
    onCreateConnection: handleCreateConnection,
    onReconnectEdge: handleReconnect,
    onDropResource: addResourceDrop,
  };

  return (
    <div className="h-screen w-screen flex flex-col bg-slate-950 text-slate-200 overflow-hidden">
      {/* Header */}
      <header className="flex items-center gap-3 px-4 h-14 bg-slate-900 border-b border-slate-800 flex-shrink-0">
        <div className="flex items-center gap-2 flex-shrink-0">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-sky-500 to-cyan-500 flex items-center justify-center">
            <Cloud className="w-5 h-5 text-white" />
          </div>
          <div className="hidden sm:block">
            <h1 className="text-sm font-bold text-slate-100 leading-tight">Cloud Vizual</h1>
            <p className="text-[10px] text-slate-500 leading-tight">Visual Cloud Architecture Designer</p>
          </div>
        </div>

        {/* Workspace tabs */}
        <div className="flex-1 min-w-0 overflow-hidden">
          <WorkspaceTabs
            projects={projectsAsType}
            activeId={ws.activeId}
            onSwitch={ws.switchProject}
            onRename={ws.renameProject}
            onDelete={ws.deleteProject}
            onNew={() => setNewArchOpen(true)}
          />
        </div>

        {/* Provider & region selectors */}
        <div className="hidden lg:flex items-center gap-1.5 flex-shrink-0">
          <div className="bg-slate-800 border border-slate-700 rounded-md px-2.5 py-1 text-[11px] font-semibold text-amber-400 flex items-center gap-1.5 shadow-sm">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-400"></span>
            AWS
          </div>
          <select
            value={ws.active?.region ?? 'us-east-1'}
            onChange={(e) => ws.setRegion(e.target.value)}
            className="bg-slate-800 border border-slate-700 rounded-md px-2 py-1 text-[11px] text-slate-300 focus:outline-none focus:border-sky-500 transition-colors"
          >
            {AWS_REGION_GROUPS.map((group) => (
              <optgroup key={group} label={group} className="bg-slate-900 text-slate-400 font-semibold">
                {AWS_REGIONS.filter((r) => r.group === group).map((r) => (
                  <option key={r.value} value={r.value} className="bg-slate-800 text-slate-100 font-normal">
                    {r.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>

        {/* View switcher */}
        <div className="flex items-center gap-1 bg-slate-800/50 rounded-lg p-0.5 flex-shrink-0">
          <ViewBtn active={view === 'design'} onClick={() => setView('design')} icon={<Cloud className="w-3.5 h-3.5" />} label="Design" />
          <ViewBtn active={view === 'code'} onClick={() => setView('code')} icon={<Code2 className="w-3.5 h-3.5" />} label="Code" />
          <ViewBtn active={view === 'analysis'} onClick={() => setView('analysis')} icon={<BarChart3 className="w-3.5 h-3.5" />} label="Analysis" badge={errorCount > 0 ? errorCount : undefined} />
        </div>

        {/* Actions */}
        <div className="flex items-center gap-1.5 flex-shrink-0">
          <button onClick={() => setShowMinimap(!showMinimap)} className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors border ${showMinimap ? 'bg-sky-500/20 text-sky-300 border-sky-500/40' : 'bg-slate-800 text-slate-400 hover:text-slate-200 border-slate-700'}`} title="Toggle minimap">
            <MapIcon className="w-3.5 h-3.5" />
          </button>
          <button onClick={() => setShowAI(!showAI)} className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors border ${showAI ? 'bg-sky-500/20 text-sky-300 border-sky-500/40' : 'bg-slate-800 text-slate-400 hover:text-slate-200 border-slate-700'}`} title="Toggle Architecture Generator">
            <Sparkles className="w-3.5 h-3.5" />
          </button>
          {nodes.length > 0 && (
            <button onClick={handleClear} className="w-8 h-8 rounded-lg bg-slate-800 text-slate-400 hover:text-red-400 flex items-center justify-center transition-colors border border-slate-700" title="Clear canvas">
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
          <button onClick={() => setNewArchOpen(true)} className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 text-slate-300 hover:bg-slate-700 text-xs font-medium transition-colors border border-slate-700">
            <Plus className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">New</span>
          </button>
          <button
            onClick={handleSave}
            disabled={isSaving}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all border ${
              savedRecently
                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 shadow-sm shadow-emerald-500/20'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700 hover:border-slate-600'
            }`}
            title="Save Architecture (Ctrl+S)"
          >
            {savedRecently ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span>Saved</span>
              </>
            ) : (
              <>
                <Save className="w-3.5 h-3.5 text-sky-400" />
                <span>Save</span>
              </>
            )}
          </button>
          <button onClick={() => setDeployOpen(true)} disabled={nodes.length === 0}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-400 disabled:bg-slate-800 disabled:text-slate-600 text-white text-xs font-semibold transition-colors">
            <Rocket className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Deploy</span>
          </button>
        </div>
      </header>

      {/* Main content */}
      <div className="flex flex-1 overflow-hidden">
        {view === 'design' && (
          <>
            <ResizablePanel side="left" initialWidth={240} minWidth={180} maxWidth={360} collapsed={leftCollapsed} onToggleCollapse={() => setLeftCollapsed(!leftCollapsed)}>
              <ResourcePalette onAddResource={addResourceClick} />
            </ResizablePanel>

            <div className="flex-1 relative overflow-hidden flex">
              {/* Canvas area */}
              <div className="flex-1 relative">
                <Canvas {...canvasProps} />
                <CostWidget
                  costLines={costLines}
                  total={totalCost}
                  pricingRegion={pricingRegion}
                  expanded={costExpanded}
                  onToggle={() => setCostExpanded(!costExpanded)}
                />
                {showMinimap && (
                  <div className="absolute bottom-12 right-4 z-20">
                    <Minimap nodes={nodes} connections={connections} selectedNodeId={selectedNodeId} onSelect={setSelectedNodeId} />
                  </div>
                )}
              </div>

              {/* Architecture generation panel */}
              {showAI && (
                <div className="w-72 flex-shrink-0 border-l border-slate-800">
                  <AIAssistant
                    onGenerate={handleAIGenerate}
                    pendingGraph={pendingGraph}
                    onAccept={handleAIAccept}
                    onReject={handleAIReject}
                    issues={issues}
                    onClose={() => setShowAI(false)}
                    isGenerating={isAIGenerating}
                    aiExplanation={aiExplanation}
                    aiWarnings={aiWarnings}
                    aiStatus={aiStatus}
                    onRefreshAIStatus={refreshAIStatus}
                  />
                </div>
              )}
            </div>

            <ResizablePanel side="right" initialWidth={300} minWidth={240} maxWidth={420} collapsed={rightCollapsed} onToggleCollapse={() => setRightCollapsed(!rightCollapsed)}>
              <PropertiesPanel
                node={selectedNode}
                onUpdate={ws.updateNodeConfig}
                onRename={ws.renameNode}
                onDelete={handleDeleteNode}
                onClose={() => setSelectedNodeId(null)}
              />
            </ResizablePanel>
          </>
        )}

        {view === 'code' && (
          <>
            <ResizablePanel side="left" initialWidth={240} minWidth={180} maxWidth={360} collapsed={leftCollapsed} onToggleCollapse={() => setLeftCollapsed(!leftCollapsed)}>
              <ResourcePalette onAddResource={addResourceClick} />
            </ResizablePanel>
            <div className="flex-1 overflow-hidden">
              <CodePanel
                main={tfCode.main}
                variables={tfCode.variables}
                outputs={tfCode.outputs}
                providers={tfCode.providers}
                versions={tfCode.versions}
                allFiles={tfCode.allFiles}
                projectName={ws.active?.name || 'architecture'}
                onClose={() => setView('design')}
              />
            </div>
            <ResizablePanel side="right" initialWidth={300} minWidth={240} maxWidth={420} collapsed={rightCollapsed} onToggleCollapse={() => setRightCollapsed(!rightCollapsed)}>
              <PropertiesPanel
                node={selectedNode}
                onUpdate={ws.updateNodeConfig}
                onRename={ws.renameNode}
                onDelete={handleDeleteNode}
                onClose={() => setSelectedNodeId(null)}
              />
            </ResizablePanel>
          </>
        )}

        {view === 'analysis' && (
          <>
            <ResizablePanel side="left" initialWidth={240} minWidth={180} maxWidth={360} collapsed={leftCollapsed} onToggleCollapse={() => setLeftCollapsed(!leftCollapsed)}>
              <ResourcePalette onAddResource={addResourceClick} />
            </ResizablePanel>
            <div className="flex-1 relative overflow-hidden">
              <Canvas {...canvasProps} />
              <CostWidget
                costLines={costLines}
                total={totalCost}
                pricingRegion={pricingRegion}
                expanded={costExpanded}
                onToggle={() => setCostExpanded(!costExpanded)}
              />
              {showMinimap && (
                <div className="absolute bottom-12 right-4 z-20">
                  <Minimap nodes={nodes} connections={connections} selectedNodeId={selectedNodeId} onSelect={setSelectedNodeId} />
                </div>
              )}
            </div>
            <div className="w-96 flex-shrink-0">
              <AnalysisPanel
                issues={issues}
                findings={findings}
                costLines={costLines}
                totalCost={totalCost}
                onJumpTo={(id) => { setSelectedNodeId(id); setView('design'); }}
                onClose={() => setView('design')}
              />
            </div>
          </>
        )}
      </div>

      {/* Status bar */}
      <StatusBar
        message={statusMsg}
        nodeCount={nodes.length}
        connectionCount={connections.length}
        cost={totalCost}
        provider={ws.active?.provider ?? 'aws'}
        region={ws.active?.region ?? 'us-east-1'}
        errorCount={errorCount}
      />

      {deployOpen && (
        <DeployModal
          key={ws.activeId ?? 'deploy-modal'}
          open={deployOpen}
          onClose={() => setDeployOpen(false)}
          resourceCount={nodes.length}
          estimatedCost={totalCost}
          errorCount={errorCount}
          tfMain={tfCode.main}
          tfFiles={tfCode.allFiles}
          backendArchitectureId={ws.active?.backendArchitectureId ?? null}
          onBackendIdAssigned={(backendId) => {
            if (ws.activeId) {
              ws.setBackendArchitectureId(ws.activeId, backendId);
            }
          }}
          nodes={nodes}
          connections={connections}
          projectName={ws.active?.name || 'Architecture'}
          defaultRegion={ws.active?.region || 'ap-south-1'}
        />
      )}
      <NewArchitectureModal
        open={newArchOpen}
        onClose={() => setNewArchOpen(false)}
        onCreate={handleNewArch}
      />
    </div>
  );
}

function ViewBtn({
  active, onClick, icon, label, badge,
}: {
  active: boolean; onClick: () => void; icon: React.ReactNode; label: string; badge?: number;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-all relative ${
        active ? 'bg-slate-700 text-sky-300' : 'text-slate-400 hover:text-slate-200'
      }`}
    >
      {icon}
      <span className="hidden xl:inline">{label}</span>
      {badge !== undefined && (
        <span className="ml-0.5 px-1.5 py-0.5 rounded-full bg-red-500 text-white text-[9px] font-bold leading-none">
          {badge}
        </span>
      )}
    </button>
  );
}
