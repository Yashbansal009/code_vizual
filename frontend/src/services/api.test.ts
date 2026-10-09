import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ArchitectureService, ProjectService, ProviderService } from './api';

const mockFetch = (data: any, ok = true) => {
  globalThis.fetch = vi.fn().mockResolvedValue({
    ok,
    json: async () => data,
  } as Response);
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe('ProjectService', () => {
  it('creates a project', async () => {
    mockFetch({ id: 1, name: 'My Project' });
    const result = await ProjectService.create('My Project');
    expect(result.name).toBe('My Project');
    expect(fetch).toHaveBeenCalledWith('/api/projects', expect.objectContaining({ method: 'POST' }));
  });

  it('lists projects', async () => {
    mockFetch([{ id: 1, name: 'My Project' }]);
    const result = await ProjectService.list();
    expect(result).toHaveLength(1);
  });

  it('throws on failed project list', async () => {
    mockFetch({}, false);
    await expect(ProjectService.list()).rejects.toThrow('Failed to load projects');
  });
});

describe('ArchitectureService', () => {
  const arch = { provider: 'aws', region: 'ap-south-1', resources: [], connections: [] };

  it('creates architecture under a project', async () => {
    mockFetch({ id: 1, name: 'My Arch', project_id: 1 });
    const result = await ArchitectureService.create(1, 'My Arch', arch);
    expect(result.name).toBe('My Arch');
    expect(fetch).toHaveBeenCalledWith(
      '/api/projects/1/architectures',
      expect.objectContaining({ method: 'POST' })
    );
  });

  it('lists architectures globally', async () => {
    mockFetch([{ id: 1 }, { id: 2 }]);
    const result = await ArchitectureService.list();
    expect(result).toHaveLength(2);
  });

  it('gets a single architecture', async () => {
    mockFetch({ id: 5, name: 'Arch 5' });
    const result = await ArchitectureService.get(5);
    expect(result.id).toBe(5);
  });

  it('exports architecture', async () => {
    mockFetch({ architecture_id: 1, architecture: arch });
    const result = await ArchitectureService.export(1);
    expect(result.architecture.provider).toBe('aws');
  });

  it('validates architecture by id', async () => {
    mockFetch({ valid: true, findings: [] });
    const result = await ArchitectureService.validate(1);
    expect(result.valid).toBe(true);
    expect(fetch).toHaveBeenCalledWith('/api/architectures/1/validate', expect.objectContaining({ method: 'POST' }));
  });

  it('validates architecture directly by payload', async () => {
    mockFetch({ valid: true, findings: [] });
    const result = await ArchitectureService.validate(arch as any);
    expect(result.valid).toBe(true);
    expect(fetch).toHaveBeenCalledWith(
      '/api/architectures/validate',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify(arch),
      })
    );
  });

  it('gets cost estimate by architecture payload', async () => {
    mockFetch({ total_monthly_cost: 0, items: [] });
    const result = await ArchitectureService.getCost(arch as any);
    expect(result.total_monthly_cost).toBe(0);
    expect(fetch).toHaveBeenCalledWith(
      '/api/architectures/cost',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify(arch),
      })
    );
  });

  it('throws on failed get', async () => {
    mockFetch({}, false);
    await expect(ArchitectureService.get(999)).rejects.toThrow('Failed to load architecture');
  });
});

describe('ProviderService', () => {
  it('lists providers', async () => {
    mockFetch([{ name: 'aws' }]);
    const result = await ProviderService.list();
    expect(result[0].name).toBe('aws');
  });

  it('gets regions for aws', async () => {
    mockFetch({ provider: 'aws', regions: ['ap-south-1', 'us-east-1'] });
    const result = await ProviderService.getRegions('aws');
    expect(result.regions).toContain('ap-south-1');
  });

  it('gets resources for aws', async () => {
    mockFetch({ provider: 'aws', resources: [{ type: 'compute' }] });
    const result = await ProviderService.getResources('aws');
    expect(result.resources).toHaveLength(1);
  });
});
