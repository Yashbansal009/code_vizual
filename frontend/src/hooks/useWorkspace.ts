import { useState, useCallback, useRef, useEffect } from 'react';
import type { ResourceNode, Connection, Project, CanvasSnapshot } from '@/types';
import { supabase } from '@/lib/supabase';
import { buildTemplate, type TemplateDef } from '@/data/templates';

const STORAGE_KEY = 'cloudviz_projects_v1';
const MAX_HISTORY = 50;

interface PersistedProject {
  id: string;
  name: string;
  nodes: ResourceNode[];
  connections: Connection[];
  provider: string;
  region: string;
  backendArchitectureId?: number;
}

function loadLocal(): PersistedProject[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw) as PersistedProject[];
  } catch {
    // ignore
  }
  return [];
}

function saveLocal(projects: PersistedProject[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(projects));
  } catch {
    // ignore
  }
}

let idc = 0;
function genId(prefix: string) {
  idc += 1;
  return `${prefix}_${Date.now()}_${idc}`;
}

function getInitialProjects(): { projects: PersistedProject[]; activeId: string | null } {
  const local = loadLocal();
  if (local.length > 0) {
    return { projects: local, activeId: local[0].id };
  }
  const tpl = buildTemplate('basic');
  const proj: PersistedProject = {
    id: genId('proj'),
    name: tpl.name,
    nodes: tpl.nodes,
    connections: tpl.connections,
    provider: 'aws',
    region: 'us-east-1',
  };
  saveLocal([proj]);
  return { projects: [proj], activeId: proj.id };
}

export function useWorkspace() {
  const [initial] = useState(getInitialProjects);
  const [projects, setProjects] = useState<PersistedProject[]>(initial.projects);
  const [activeId, setActiveId] = useState<string | null>(initial.activeId);
  const [loaded, setLoaded] = useState(true);

  // Undo/redo history per project
  const historyRef = useRef<Map<string, CanvasSnapshot[]>>(new Map());
  const futureRef = useRef<Map<string, CanvasSnapshot[]>>(new Map());
  const [historyVersion, setHistoryVersion] = useState(0);

  const active = projects.find((p) => p.id === activeId) ?? null;

  // Background sync with Supabase (non-blocking)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const queryPromise = supabase
          .from('projects')
          .select('*')
          .order('created_at', { ascending: true });
        
        // Timeout after 2s so it never stalls
        const timeoutPromise = new Promise<{ data: null; error: Error }>((_, reject) =>
          setTimeout(() => reject(new Error('Supabase timeout')), 2000)
        );

        const { data, error } = await Promise.race([queryPromise, timeoutPromise]) as {
          data: Record<string, unknown>[] | null;
          error: unknown;
        };

        if (error) throw error;
        if (cancelled) return;
        if (data && data.length > 0) {
          const mapped: PersistedProject[] = data.map((r: Record<string, unknown>) => ({
            id: r.id as string,
            name: r.name as string,
            nodes: r.nodes as ResourceNode[],
            connections: r.connections as Connection[],
            provider: (r.provider as string) ?? 'aws',
            region: (r.region as string) ?? 'us-east-1',
          }));
          setProjects(mapped);
          setActiveId((prev) => (mapped.some((m) => m.id === prev) ? prev : mapped[0].id));
          saveLocal(mapped);
        }
      } catch {
        // Fallback already loaded synchronously
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Persist to Supabase + localStorage
  const persist = useCallback((updated: PersistedProject[]) => {
    setProjects(updated);
    saveLocal(updated);
  }, []);

  const pushHistory = useCallback(
    (projId: string, snapshot: CanvasSnapshot) => {
      const hist = historyRef.current.get(projId) ?? [];
      historyRef.current.set(projId, [...hist, snapshot].slice(-MAX_HISTORY));
      futureRef.current.set(projId, []);
      setHistoryVersion((v) => v + 1);
    },
    []
  );

  const snapshot = useCallback(
    (projId: string): CanvasSnapshot => {
      const p = projects.find((x) => x.id === projId);
      return {
        nodes: p ? structuredClone(p.nodes) : [],
        connections: p ? structuredClone(p.connections) : [],
      };
    },
    [projects]
  );

  // Mutations — each takes a snapshot for undo BEFORE applying
  const mutateActive = useCallback(
    (fn: (p: PersistedProject) => PersistedProject, recordHistory = true) => {
      if (!activeId) return;
      setProjects((prev) => {
        const proj = prev.find((p) => p.id === activeId);
        if (!proj) return prev;
        if (recordHistory) {
          const hist = historyRef.current.get(activeId) ?? [];
          historyRef.current.set(activeId, [...hist, {
            nodes: structuredClone(proj.nodes),
            connections: structuredClone(proj.connections),
          }].slice(-MAX_HISTORY));
          futureRef.current.set(activeId, []);
        }
        const updated = fn(proj);
        const next = prev.map((p) => (p.id === activeId ? updated : p));
        saveLocal(next);
        return next;
      });
    },
    [activeId]
  );

  // Async upsert to Supabase (debounced via caller)
  const saveToSupabase = useCallback(async () => {
    if (!activeId) return;
    const proj = projects.find((p) => p.id === activeId);
    if (!proj) return;
    try {
      await supabase.from('projects').upsert({
        id: proj.id,
        name: proj.name,
        nodes: proj.nodes,
        connections: proj.connections,
        provider: proj.provider,
        region: proj.region,
        updated_at: new Date().toISOString(),
      });
    } catch {
      // offline fallback already saved locally
    }
  }, [activeId, projects]);

  const undo = useCallback(() => {
    if (!activeId) return;
    const hist = historyRef.current.get(activeId) ?? [];
    if (hist.length === 0) return;
    const prev = hist[hist.length - 1];
    const newHist = hist.slice(0, -1);
    historyRef.current.set(activeId, newHist);
    setProjects((cur) => {
      const proj = cur.find((p) => p.id === activeId);
      if (!proj) return cur;
      const fut = futureRef.current.get(activeId) ?? [];
      futureRef.current.set(activeId, [...fut, {
        nodes: structuredClone(proj.nodes),
        connections: structuredClone(proj.connections),
      }]);
      const next = cur.map((p) => (p.id === activeId ? { ...p, nodes: prev.nodes, connections: prev.connections } : p));
      saveLocal(next);
      return next;
    });
    setHistoryVersion((v) => v + 1);
  }, [activeId]);

  const redo = useCallback(() => {
    if (!activeId) return;
    const fut = futureRef.current.get(activeId) ?? [];
    if (fut.length === 0) return;
    const nextSnap = fut[fut.length - 1];
    const newFut = fut.slice(0, -1);
    futureRef.current.set(activeId, newFut);
    setProjects((cur) => {
      const proj = cur.find((p) => p.id === activeId);
      if (!proj) return cur;
      const hist = historyRef.current.get(activeId) ?? [];
      historyRef.current.set(activeId, [...hist, {
        nodes: structuredClone(proj.nodes),
        connections: structuredClone(proj.connections),
      }]);
      const next = cur.map((p) => (p.id === activeId ? { ...p, nodes: nextSnap.nodes, connections: nextSnap.connections } : p));
      saveLocal(next);
      return next;
    });
    setHistoryVersion((v) => v + 1);
  }, [activeId]);

  const canUndo = (() => {
    void historyVersion;
    return (historyRef.current.get(activeId ?? '') ?? []).length > 0;
  })();
  const canRedo = (() => {
    void historyVersion;
    return (futureRef.current.get(activeId ?? '') ?? []).length > 0;
  })();

  // Node operations
  const addNode = useCallback((node: ResourceNode) => {
    mutateActive((p) => ({ ...p, nodes: [...p.nodes, node] }));
  }, [mutateActive]);

  const moveNode = useCallback((id: string, pos: { x: number; y: number }) => {
    mutateActive((p) => ({
      ...p,
      nodes: p.nodes.map((n) => (n.id === id ? { ...n, position: pos } : n)),
    }), false);
  }, [mutateActive]);

  const updateNodeConfig = useCallback((id: string, config: Record<string, string | number | boolean>) => {
    mutateActive((p) => ({
      ...p,
      nodes: p.nodes.map((n) => (n.id === id ? { ...n, config } : n)),
    }));
  }, [mutateActive]);

  const renameNode = useCallback((id: string, name: string) => {
    mutateActive((p) => ({
      ...p,
      nodes: p.nodes.map((n) => (n.id === id ? { ...n, name } : n)),
    }));
  }, [mutateActive]);

  const deleteNode = useCallback((id: string) => {
    mutateActive((p) => ({
      ...p,
      nodes: p.nodes.filter((n) => n.id !== id),
      connections: p.connections.filter((c) => c.from !== id && c.to !== id),
    }));
  }, [mutateActive]);

  const addConnection = useCallback((from: string, to: string) => {
    if (from === to) return;
    mutateActive((p) => {
      if (p.connections.some((c) => c.from === from && c.to === to)) return p;
      return { ...p, connections: [...p.connections, { id: genId('conn'), from, to }] };
    });
  }, [mutateActive]);

  const deleteConnection = useCallback((id: string) => {
    mutateActive((p) => ({ ...p, connections: p.connections.filter((c) => c.id !== id) }));
  }, [mutateActive]);

  const reconnectEdge = useCallback((connId: string, from: string, to: string) => {
    mutateActive((p) => ({
      ...p,
      connections: p.connections.map((c) => (c.id === connId ? { ...c, from, to } : c)),
    }));
  }, [mutateActive]);

  // Project operations
  const newProject = useCallback((template: TemplateDef, name?: string) => {
    const proj: PersistedProject = {
      id: genId('proj'),
      name: name ?? template.name,
      nodes: template.nodes,
      connections: template.connections,
      provider: 'aws',
      region: 'us-east-1',
    };
    setProjects((prev) => {
      const next = [...prev, proj];
      saveLocal(next);
      return next;
    });
    setActiveId(proj.id);
    // Create in Supabase
    (async () => {
      try {
        await supabase.from('projects').insert({
          id: proj.id,
          name: proj.name,
          nodes: proj.nodes,
          connections: proj.connections,
          provider: proj.provider,
          region: proj.region,
        });
      } catch {
        // offline
      }
    })();
    return proj.id;
  }, []);

  const switchProject = useCallback((id: string) => {
    setActiveId(id);
  }, []);

  const renameProject = useCallback((id: string, name: string) => {
    setProjects((prev) => {
      const next = prev.map((p) => (p.id === id ? { ...p, name } : p));
      saveLocal(next);
      return next;
    });
  }, []);

  const deleteProject = useCallback((id: string) => {
    setProjects((prev) => {
      const next = prev.filter((p) => p.id !== id);
      saveLocal(next);
      if (id === activeId) {
        setActiveId(next[0]?.id ?? null);
      }
      // If no projects left, create a blank one
      if (next.length === 0) {
        const tpl = buildTemplate('blank');
        const proj: PersistedProject = {
          id: genId('proj'),
          name: 'Untitled Architecture',
          nodes: tpl.nodes,
          connections: tpl.connections,
          provider: 'aws',
          region: 'us-east-1',
        };
        saveLocal([proj]);
        setActiveId(proj.id);
        return [proj];
      }
      return next;
    });
    historyRef.current.delete(id);
    futureRef.current.delete(id);
    (async () => {
      try {
        await supabase.from('projects').delete().eq('id', id);
      } catch {
        // offline
      }
    })();
  }, [activeId]);

  const setProvider = useCallback((provider: string) => {
    mutateActive((p) => ({ ...p, provider }), false);
  }, [mutateActive]);

  const setRegion = useCallback((region: string) => {
    mutateActive((p) => ({ ...p, region }), false);
  }, [mutateActive]);

  const loadGraph = useCallback((nodes: ResourceNode[], connections: Connection[]) => {
    mutateActive((p) => ({ ...p, nodes, connections }));
  }, [mutateActive]);

  const clearCanvas = useCallback(() => {
    mutateActive((p) => ({ ...p, nodes: [], connections: [] }));
  }, [mutateActive]);

  const setBackendArchitectureId = useCallback((projId: string, backendId: number) => {
    setProjects((prev) => {
      const next = prev.map((p) => (p.id === projId ? { ...p, backendArchitectureId: backendId } : p));
      saveLocal(next);
      return next;
    });
  }, []);

  return {
    loaded,
    projects,
    active,
    activeId,
    canUndo,
    canRedo,
    undo,
    redo,
    addNode,
    moveNode,
    updateNodeConfig,
    renameNode,
    deleteNode,
    addConnection,
    deleteConnection,
    reconnectEdge,
    newProject,
    switchProject,
    renameProject,
    deleteProject,
    setProvider,
    setRegion,
    loadGraph,
    clearCanvas,
    setBackendArchitectureId,
    saveToSupabase,
    snapshot,
    pushHistory,
  };
}

export type Workspace = ReturnType<typeof useWorkspace>;

export function genNodeId(): string {
  return genId('node');
}

export function genConnId(): string {
  return genId('conn');
}
