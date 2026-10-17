import { AWSCredentials, Architecture } from '../types';

const API_BASE = '/api';

function buildAwsHeaders(credentials?: AWSCredentials): Record<string, string> {
  const headers: Record<string, string> = {};
  if (credentials?.accessKeyId && credentials?.secretAccessKey) {
    headers['X-AWS-Access-Key-Id'] = credentials.accessKeyId.trim();
    headers['X-AWS-Secret-Access-Key'] = credentials.secretAccessKey.trim();
    if (credentials.region) {
      headers['X-AWS-Region'] = credentials.region.trim();
    }
    if (credentials.sessionToken) {
      headers['X-AWS-Session-Token'] = credentials.sessionToken.trim();
    }
  }
  return headers;
}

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

  // --- Phase 2 methods ---

  static async validate(target: number | Architecture) {
    let response: Response;
    if (typeof target === 'number') {
      response = await fetch(`${API_BASE}/architectures/${target}/validate`, { method: 'POST' });
    } else {
      response = await fetch(`${API_BASE}/architectures/validate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(target),
      });
    }
    if (!response.ok) throw new Error('Failed to validate architecture');
    return response.json();
  }

  static async getCost(target: number | Architecture) {
    let response: Response;
    if (typeof target === 'number') {
      response = await fetch(`${API_BASE}/architectures/${target}/cost`);
    } else {
      response = await fetch(`${API_BASE}/architectures/cost`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(target),
      });
    }
    if (!response.ok) throw new Error('Failed to estimate cost');
    return response.json();
  }

  static async generateTerraform(id: number) {
    const response = await fetch(`${API_BASE}/architectures/${id}/terraform/generate`, { method: 'POST' });
    if (!response.ok) {
      const err = await response.json().catch(() => ({ detail: 'Failed to generate Terraform' }));
      throw Object.assign(new Error(err?.detail?.message || 'Failed to generate Terraform'), { data: err });
    }
    return response.json();
  }

  static async getTerraform(id: number) {
    const response = await fetch(`${API_BASE}/architectures/${id}/terraform`);
    if (!response.ok) throw new Error('Failed to get Terraform');
    return response.json();
  }

  static async aiAnalyze(id: number) {
    const response = await fetch(`${API_BASE}/architectures/${id}/ai/analyze`, { method: 'POST' });
    if (!response.ok) {
      const err = await response.json().catch(() => ({ detail: 'AI unavailable' }));
      throw Object.assign(new Error(err?.detail?.message || 'AI unavailable'), { data: err, aiUnavailable: true });
    }
    return response.json();
  }

  static async aiRecommendations(id: number) {
    const response = await fetch(`${API_BASE}/architectures/${id}/ai/recommendations`, { method: 'POST' });
    if (!response.ok) {
      const err = await response.json().catch(() => ({ detail: 'AI unavailable' }));
      throw Object.assign(new Error(err?.detail?.message || 'AI unavailable'), { data: err, aiUnavailable: true });
    }
    return response.json();
  }

  // Phase 3 Deployment Methods
  static async createDeployment(architectureId: number, payload: any) {
    const response = await fetch(`${API_BASE}/architectures/${architectureId}/deployments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      const err = await response.json().catch(() => null);
      const msg = (err && (err.detail || err.error || err.message)) || 'Failed to create deployment';
      throw new Error(typeof msg === 'string' ? msg : JSON.stringify(msg));
    }
    return response.json();
  }

  static async getDeployment(deploymentId: number) {
    const response = await fetch(`${API_BASE}/deployments/${deploymentId}`);
    if (!response.ok) throw new Error('Failed to get deployment');
    return response.json();
  }

  static async listDeployments(architectureId: number) {
    const response = await fetch(`${API_BASE}/architectures/${architectureId}/deployments`);
    if (!response.ok) throw new Error('Failed to list deployments');
    return response.json();
  }

  static async generateTerraformForDeployment(deploymentId: number) {
    const response = await fetch(`${API_BASE}/deployments/${deploymentId}/generate-terraform`, { method: 'POST' });
    if (!response.ok) {
      const err = await response.json().catch(() => ({ error: 'Failed to generate terraform' }));
      return { ok: false, error: err?.error || err?.detail || 'Failed to generate terraform' };
    }
    const data = await response.json();
    return { ok: true, ...data };
  }

  static downloadTerraformZip(deploymentId: number) {
    const url = `${API_BASE}/deployments/${deploymentId}/download-terraform`;
    const a = document.createElement('a');
    a.href = url;
    a.download = `terraform-deployment-${deploymentId}.zip`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  static async runSecurityScan(deploymentId: number) {
    const response = await fetch(`${API_BASE}/deployments/${deploymentId}/security-scan`, { method: 'POST' });
    if (!response.ok) {
      const err = await response.json().catch(() => ({ error: 'Security scan failed' }));
      return { ok: false, error: err?.error || err?.detail || 'Security scan failed' };
    }
    const data = await response.json();
    return { ok: true, ...data };
  }

  static async getSecurityScanResults(deploymentId: number) {
    const response = await fetch(`${API_BASE}/deployments/${deploymentId}/security-scan-results`);
    if (!response.ok) throw new Error('Failed to get security scan results');
    return response.json();
  }

  static async runTerraformPlan(deploymentId: number, credentials?: AWSCredentials) {
    const headers = buildAwsHeaders(credentials);
    const response = await fetch(`${API_BASE}/deployments/${deploymentId}/plan`, {
      method: 'POST',
      headers,
    });
    if (!response.ok) {
      const err = await response.json().catch(() => ({ error: 'Terraform plan failed' }));
      return { ok: false, error: err?.error || err?.detail || 'Terraform plan failed' };
    }
    const data = await response.json();
    return { ok: true, ...data };
  }

  static async getTerraformPlanResults(deploymentId: number) {
    const response = await fetch(`${API_BASE}/deployments/${deploymentId}/plan`);
    if (!response.ok) throw new Error('Failed to get plan results');
    return response.json();
  }

  static async approveDeployment(deploymentId: number, payload: any) {
    const response = await fetch(`${API_BASE}/deployments/${deploymentId}/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      const err = await response.json().catch(() => ({ error: 'Approval failed' }));
      return { ok: false, error: err?.error || err?.detail || 'Approval failed' };
    }
    const data = await response.json();
    return { ok: true, ...data };
  }

  static async applyDeployment(deploymentId: number, credentials?: AWSCredentials) {
    const headers = buildAwsHeaders(credentials);
    const response = await fetch(`${API_BASE}/deployments/${deploymentId}/apply`, {
      method: 'POST',
      headers,
    });
    if (!response.ok) {
      const err = await response.json().catch(() => ({ error: 'Apply failed' }));
      return { ok: false, error: err?.error || err?.detail || 'Apply failed' };
    }
    const data = await response.json();
    return { ok: true, ...data };
  }

  static async getDeploymentOutputs(deploymentId: number) {
    const response = await fetch(`${API_BASE}/deployments/${deploymentId}/outputs`);
    if (!response.ok) throw new Error('Failed to get deployment outputs');
    return response.json();
  }

  static async destroyDeployment(deploymentId: number, credentials?: AWSCredentials) {
    const headers = buildAwsHeaders(credentials);
    const response = await fetch(`${API_BASE}/deployments/${deploymentId}/destroy`, {
      method: 'POST',
      headers,
    });
    if (!response.ok) {
      const err = await response.json().catch(() => ({ detail: 'Destroy failed' }));
      const msg = err?.detail?.message || err?.detail || err?.error || 'Destroy failed';
      return { ok: false, error: msg };
    }
    const data = await response.json();
    return { ok: true, ...data };
  }
}

export class AIService {
  static async status() {
    const response = await fetch(`${API_BASE}/ai/status`);
    if (!response.ok) throw new Error('Failed to check AI status');
    return response.json();
  }

  static async generate(prompt: string, provider = 'aws', region = 'ap-south-1') {
    const response = await fetch(`${API_BASE}/ai/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt, provider, region }),
    });
    if (!response.ok) {
      const err = await response.json().catch(() => ({ detail: 'AI unavailable' }));
      throw Object.assign(new Error(err?.detail?.message || 'AI unavailable'), { data: err, aiUnavailable: true });
    }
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
