const API_BASE = '/api';

export class ProjectService {
  static async create(name: string, description = '') {
    const response = await fetch(`${API_BASE}/projects`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, description }),
    });
    if (!response.ok) throw new Error('Failed to create project');
    return response.json();
  }

  static async list() {
    const response = await fetch(`${API_BASE}/projects`);
    if (!response.ok) throw new Error('Failed to load projects');
    return response.json();
  }

  static async get(id: number) {
    const response = await fetch(`${API_BASE}/projects/${id}`);
    if (!response.ok) throw new Error('Failed to load project');
    return response.json();
  }

  static async delete(id: number) {
    const response = await fetch(`${API_BASE}/projects/${id}`, { method: 'DELETE' });
    if (!response.ok) throw new Error('Failed to delete project');
  }
}

export class ArchitectureService {
  /** Create architecture under a project */
  static async create(projectId: number, name: string, architecture: any) {
    const response = await fetch(`${API_BASE}/projects/${projectId}/architectures`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, architecture }),
    });
    if (!response.ok) throw new Error('Failed to create architecture');
    return response.json();
  }

  /** List architectures for a project */
  static async listForProject(projectId: number) {
    const response = await fetch(`${API_BASE}/projects/${projectId}/architectures`);
    if (!response.ok) throw new Error('Failed to load architectures');
    return response.json();
  }

  /** List all architectures globally */
  static async list() {
    const response = await fetch(`${API_BASE}/architectures`);
    if (!response.ok) throw new Error('Failed to load architectures');
    return response.json();
  }

  static async get(id: number) {
    const response = await fetch(`${API_BASE}/architectures/${id}`);
    if (!response.ok) throw new Error('Failed to load architecture');
    return response.json();
  }

  static async update(id: number, name?: string, architecture?: any) {
    const response = await fetch(`${API_BASE}/architectures/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, architecture }),
    });
    if (!response.ok) throw new Error('Failed to update architecture');
    return response.json();
  }

  static async delete(id: number) {
    const response = await fetch(`${API_BASE}/architectures/${id}`, { method: 'DELETE' });
    if (!response.ok) throw new Error('Failed to delete architecture');
  }

  static async export(id: number) {
    const response = await fetch(`${API_BASE}/architectures/${id}/export`);
    if (!response.ok) throw new Error('Failed to export architecture');
    return response.json();
  }

  static async validate(id: number) {
    const response = await fetch(`${API_BASE}/architectures/${id}/validate`, { method: 'POST' });
    if (!response.ok) throw new Error('Failed to validate architecture');
    return response.json();
  }
}

export class ProviderService {
  static async list() {
    const response = await fetch(`${API_BASE}/providers`);
    if (!response.ok) throw new Error('Failed to load providers');
    return response.json();
  }

  static async getRegions(provider: string) {
    const response = await fetch(`${API_BASE}/providers/${provider}/regions`);
    if (!response.ok) throw new Error('Failed to load regions');
    return response.json();
  }

  static async getResources(provider: string) {
    const response = await fetch(`${API_BASE}/providers/${provider}/resources`);
    if (!response.ok) throw new Error('Failed to load resources');
    return response.json();
  }
}
