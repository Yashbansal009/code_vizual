const API_BASE = '/api';

export class ArchitectureService {
  static async create(name: string, architecture: any) {
    const response = await fetch(`${API_BASE}/architectures`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, architecture }),
    });
    if (!response.ok) {
      throw new Error('Failed to create architecture');
    }
    return response.json();
  }

  static async list() {
    const response = await fetch(`${API_BASE}/architectures`);
    if (!response.ok) {
      throw new Error('Failed to load architectures');
    }
    return response.json();
  }

  static async get(id: number) {
    const response = await fetch(`${API_BASE}/architectures/${id}`);
    if (!response.ok) {
      throw new Error('Failed to load architecture');
    }
    return response.json();
  }
}
