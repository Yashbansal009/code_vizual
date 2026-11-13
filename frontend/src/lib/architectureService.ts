
import type { ResourceNode, Connection, ResourceKind } from '@/types';

export interface AWSCredentials {
  accessKeyId: string;
  secretAccessKey: string;
  region?: string;
  sessionToken?: string;
}

export interface DeploymentRecord {
  id: number;
  architecture_id: number;
  status: string;
  apply_status?: string | null;
  plan_summary?: {
    to_create?: number;
    to_modify?: number;
    to_destroy?: number;
    [key: string]: unknown;
  } | null;
  error_message?: string | null;
  terraform_outputs?: Record<string, any> | null;
  created_at?: string;
}

export interface BackendArchitecturePayload {
  version: string;
  provider: string;
  region: string;
  resources: Array<{
    id: string;
    name: string;
    type: string;
    provider_type: string;
    properties: Record<string, any>;
    position: { x: number; y: number };
  }>;
  connections: Array<{
    id: string;
    from: string;
    to: string;
    relationship: string;
  }>;
}

export function buildAwsHeaders(credentials?: AWSCredentials): Record<string, string> {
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

export function toBackendArchitecture(
  nodes: ResourceNode[],
  connections: Connection[],
  region: string
): BackendArchitecturePayload {
  const kindToProviderType: Record<string, { type: string; provider_type: string }> = {
    // Networking
    vpc: { type: 'networking', provider_type: 'aws_vpc' },
    subnet: { type: 'networking', provider_type: 'aws_subnet' },
    igw: { type: 'networking', provider_type: 'aws_internet_gateway' },
    nat_gateway: { type: 'networking', provider_type: 'aws_nat_gateway' },
    alb: { type: 'load_balancer', provider_type: 'aws_lb' },
    apigateway: { type: 'networking', provider_type: 'aws_apigatewayv2_api' },
    cloudfront: { type: 'networking', provider_type: 'aws_cloudfront_distribution' },
    route53: { type: 'networking', provider_type: 'aws_route53_zone' },
    // Compute
    ec2: { type: 'compute', provider_type: 'aws_instance' },
    asg: { type: 'compute', provider_type: 'aws_autoscaling_group' },
    lambda: { type: 'compute', provider_type: 'aws_lambda_function' },
    ecs: { type: 'compute', provider_type: 'aws_ecs_service' },
    eks: { type: 'compute', provider_type: 'aws_eks_cluster' },
    ecr: { type: 'compute', provider_type: 'aws_ecr_repository' },
    // Messaging
    sqs: { type: 'compute', provider_type: 'aws_sqs_queue' },
    sns: { type: 'compute', provider_type: 'aws_sns_topic' },
    kinesis: { type: 'compute', provider_type: 'aws_kinesis_stream' },
    // Database
    rds: { type: 'database', provider_type: 'aws_rds_instance' },
    dynamodb: { type: 'database', provider_type: 'aws_dynamodb_table' },
    elasticache: { type: 'database', provider_type: 'aws_elasticache_cluster' },
    elasticsearchservice: { type: 'database', provider_type: 'aws_opensearch_domain' },
    // Storage
    s3: { type: 'storage', provider_type: 'aws_s3_bucket' },
    // Security
    iam: { type: 'security', provider_type: 'aws_iam_role' },
    security_group: { type: 'security', provider_type: 'aws_security_group' },
    cognito: { type: 'security', provider_type: 'aws_cognito_user_pool' },
    secrets_manager: { type: 'security', provider_type: 'aws_secretsmanager_secret' },
    waf: { type: 'security', provider_type: 'aws_wafv2_web_acl' },
    cloudwatch: { type: 'security', provider_type: 'aws_cloudwatch_metric_alarm' },
  };

  const resources = nodes.map((node) => {
    const mapping = kindToProviderType[node.kind] || {
      type: 'compute',
      provider_type: `aws_${node.kind}`,
    };

    const properties: Record<string, any> = { ...node.config };

    if (node.kind === 's3') {
      const customName = typeof properties.bucket_name === 'string' ? properties.bucket_name.trim() : '';
      const genericNames = ['s3-bucket', 's3', 'bucket', 'my-bucket', 'test-bucket'];
      if (!customName || genericNames.includes(customName.toLowerCase())) {
        delete properties.bucket_name;
        delete properties.bucket;
      } else {
        properties.bucket_name = customName.toLowerCase().replace(/[^a-z0-9-]/g, '-').slice(0, 50);
      }
      if (properties.versioning === undefined) properties.versioning = true;
    } else if (node.kind === 'rds') {
      properties.engine = properties.engine || 'postgres';
      properties.engine_version = properties.engine_version || (properties.engine === 'postgres' ? '16' : '8.0');
      properties.instance_class = properties.instance_class || 'db.t3.micro';
      properties.allocated_storage = Number(properties.allocated_storage || 20);
    } else if (node.kind === 'ec2' || node.kind === 'asg') {
      properties.instance_type = properties.instance_type || 't3.micro';
      if (node.kind === 'ec2') {
        properties.ami = properties.ami || (node.config?.ami as string) || 'amazon-linux-2023';
      }
      properties.app_port = Number(properties.app_port || 80);
      const deploymentSource = String(properties.deployment_source || 'none').toLowerCase();
      if (deploymentSource === 'docker') {
        properties.app_type = 'docker';
        properties.container_port = Number(properties.docker_port || 80);
      } else if (deploymentSource === 'git') {
        properties.app_type = 'git';
        properties.git_repo = properties.git_repo_url;
        properties.git_branch = properties.git_branch || 'main';
        properties.container_port = Number(properties.docker_port || 80);
      } else if (deploymentSource === 'script') {
        properties.app_type = 'script';
        properties.user_data = properties.startup_script;
      }
    } else if (node.kind === 'alb') {
      properties.port = Number(properties.port || 80);
      properties.protocol = properties.protocol || 'HTTP';
      properties.target_protocol = properties.target_protocol || 'HTTP';
      properties.health_check_path = properties.health_check_path || '/';
    }

    return {
      id: node.id,
      name: node.name.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-_]/g, ''),
      type: mapping.type,
      provider_type: mapping.provider_type,
      properties,
      position: {
        x: node.position.x,
        y: node.position.y,
      },
    };
  });

  const backendConnections = connections.map((conn) => ({
    id: conn.id,
    from: conn.from,
    to: conn.to,
    relationship: 'contains',
  }));

  return {
    version: '1.0',
    provider: 'aws',
    region,
    resources,
    connections: backendConnections,
  };
}

const PROVIDER_TYPE_TO_KIND: Record<string, ResourceKind> = {
  aws_vpc: 'vpc',
  aws_subnet: 'subnet',
  aws_internet_gateway: 'igw',
  aws_nat_gateway: 'nat_gateway',
  aws_lb: 'alb',
  aws_apigatewayv2_api: 'apigateway',
  aws_cloudfront_distribution: 'cloudfront',
  aws_route53_zone: 'route53',
  aws_instance: 'ec2',
  aws_autoscaling_group: 'asg',
  aws_lambda_function: 'lambda',
  aws_ecs_service: 'ecs',
  aws_eks_cluster: 'eks',
  aws_ecr_repository: 'ecr',
  aws_sqs_queue: 'sqs',
  aws_sns_topic: 'sns',
  aws_kinesis_stream: 'kinesis',
  aws_rds_instance: 'rds',
  aws_dynamodb_table: 'dynamodb',
  aws_elasticache_cluster: 'elasticache',
  aws_opensearch_domain: 'elasticsearchservice',
  aws_s3_bucket: 's3',
  aws_iam_role: 'iam',
  aws_security_group: 'security_group',
  aws_cognito_user_pool: 'cognito',
  aws_secretsmanager_secret: 'secrets_manager',
  aws_wafv2_web_acl: 'waf',
  aws_cloudwatch_metric_alarm: 'cloudwatch',
};

export function fromBackendArchitecture(backendArch: any): {
  nodes: ResourceNode[];
  connections: Connection[];
} {
  if (!backendArch) return { nodes: [], connections: [] };

  const rawResources = Array.isArray(backendArch.resources) ? backendArch.resources : [];
  const rawConnections = Array.isArray(backendArch.connections) ? backendArch.connections : [];

  const nodes: ResourceNode[] = rawResources.map((res: any, idx: number) => {
    const providerType = (res.provider_type || '').toLowerCase();
    const typeStr = (res.type || '').toLowerCase();
    const idStr = (res.id || '').toLowerCase();

    let kind: ResourceKind = 'ec2';
    if (providerType && PROVIDER_TYPE_TO_KIND[providerType]) {
      kind = PROVIDER_TYPE_TO_KIND[providerType];
    } else {
      for (const [pt, k] of Object.entries(PROVIDER_TYPE_TO_KIND)) {
        if (idStr.includes(k) || typeStr.includes(k) || providerType.includes(k)) {
          kind = k;
          break;
        }
      }
    }

    const col = idx % 4;
    const row = Math.floor(idx / 4);
    const pos = {
      x: typeof res.position?.x === 'number' && res.position.x > 0 ? res.position.x : col * 260 + 80,
      y: typeof res.position?.y === 'number' && res.position.y > 0 ? res.position.y : row * 180 + 80,
    };

    return {
      id: res.id || `node-${idx + 1}`,
      kind,
      name: res.name || (res.id ? String(res.id) : `Resource ${idx + 1}`),
      position: pos,
      config: (res.properties && typeof res.properties === 'object') ? res.properties : {},
    };
  });

  const connections: Connection[] = rawConnections.map((c: any, idx: number) => ({
    id: c.id || `conn-${idx + 1}`,
    from: c.from || c.source,
    to: c.to || c.target,
    label: c.relationship || c.label,
  }));

  return { nodes, connections };
}

export const ArchitectureService = {
  /**
   * Syncs the current canvas architecture to the backend database.
   * If existingBackendId exists, updates it; otherwise creates a new record.
   */
  async syncArchitecture(
    name: string,
    region: string,
    nodes: ResourceNode[],
    connections: Connection[],
    existingBackendId?: number | null
  ): Promise<number> {
    const archData = toBackendArchitecture(nodes, connections, region);

    if (existingBackendId) {
      try {
        const updateRes = await fetch(`/api/architectures/${existingBackendId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name, architecture: archData }),
        });
        if (updateRes.ok) {
          const updated = await updateRes.json();
          return updated.id;
        }
      } catch {
        // Fall back to creating a new architecture
      }
    }

    // Try finding or creating under default project (ID 1)
    const createRes = await fetch('/api/projects/1/architectures', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: name || 'Architecture', architecture: archData }),
    });

    if (!createRes.ok) {
      const err = await createRes.json().catch(() => ({ detail: 'Failed to save architecture' }));
      throw new Error(typeof err.detail === 'string' ? err.detail : JSON.stringify(err.detail || err));
    }

    const created = await createRes.json();
    return created.id;
  },

  async listDeployments(architectureId: number | string): Promise<DeploymentRecord[]> {
    const response = await fetch(`/api/architectures/${encodeURIComponent(architectureId)}/deployments`);
    if (!response.ok) return [];
    const data: unknown = await response.json().catch(() => []);
    if (!Array.isArray(data)) return [];
    return data as DeploymentRecord[];
  },

  async createDeployment(architectureId: number, payload: { mode: 'deploy' | 'generate_only' } = { mode: 'deploy' }): Promise<DeploymentRecord> {
    const response = await fetch(`/api/architectures/${architectureId}/deployments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      const err = await response.json().catch(() => null);
      throw new Error(err?.detail || err?.message || 'Failed to create deployment');
    }
    return response.json();
  },

  async generateTerraformForDeployment(deploymentId: number): Promise<{ ok: boolean; error?: string }> {
    const response = await fetch(`/api/deployments/${deploymentId}/generate-terraform`, {
      method: 'POST',
    });
    if (!response.ok) {
      const err = await response.json().catch(() => null);
      const msg = err?.detail?.message || err?.detail || err?.error || 'Failed to generate Terraform';
      throw new Error(typeof msg === 'string' ? msg : JSON.stringify(msg));
    }
    return response.json();
  },

  async runTerraformPlan(deploymentId: number, credentials: AWSCredentials): Promise<{ ok: boolean; error?: string }> {
    const headers = buildAwsHeaders(credentials);
    const response = await fetch(`/api/deployments/${deploymentId}/plan`, {
      method: 'POST',
      headers,
    });
    if (!response.ok) {
      const err = await response.json().catch(() => null);
      throw new Error(err?.detail || err?.error || 'Terraform plan request failed');
    }
    return response.json();
  },

  async getDeployment(deploymentId: number): Promise<DeploymentRecord> {
    const response = await fetch(`/api/deployments/${deploymentId}`);
    if (!response.ok) throw new Error('Failed to get deployment details');
    return response.json();
  },

  async approveDeployment(deploymentId: number, payload: { reason?: string; security_override?: boolean } = { reason: 'Approved via Cloud Vizual' }): Promise<any> {
    const response = await fetch(`/api/deployments/${deploymentId}/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      const err = await response.json().catch(() => null);
      throw new Error(err?.detail || err?.error || 'Failed to approve deployment');
    }
    return response.json();
  },

  async applyDeployment(deploymentId: number, credentials: AWSCredentials): Promise<{ ok: boolean; error?: string }> {
    const headers = buildAwsHeaders(credentials);
    const response = await fetch(`/api/deployments/${deploymentId}/apply`, {
      method: 'POST',
      headers,
    });
    if (!response.ok) {
      const err = await response.json().catch(() => null);
      throw new Error(err?.detail || err?.error || 'Failed to trigger Terraform apply');
    }
    return response.json();
  },

  async destroyDeployment(deploymentId: number, credentials?: AWSCredentials): Promise<{ ok: boolean; error?: string; output?: string }> {
    const headers = buildAwsHeaders(credentials);
    const response = await fetch(`/api/deployments/${deploymentId}/destroy`, {
      method: 'POST',
      headers,
    });
    const data = await response.json().catch(() => ({})) as { ok?: boolean; error?: string; output?: string; detail?: any };
    if (!response.ok) {
      const msg = data.detail?.message || data.detail || data.error || 'Unable to destroy AWS infrastructure.';
      return { ok: false, error: typeof msg === 'string' ? msg : JSON.stringify(msg) };
    }
    return { ok: data.ok !== false, error: data.error, output: data.output };
  },

  async markDeploymentDestroyed(deploymentId: number): Promise<void> {
    const response = await fetch(`/api/deployments/${deploymentId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apply_status: 'destroyed' }),
    }).catch(() => null);
  },

  async getTerraformFiles(architectureId: number): Promise<Record<string, string> | null> {
    try {
      const response = await fetch(`/api/architectures/${architectureId}/terraform`);
      if (!response.ok) return null;
      const data = await response.json();
      if (data?.files) {
        const files: Record<string, string> = {};
        for (const [k, v] of Object.entries(data.files)) {
          if (typeof v === 'string' && v.trim()) {
            const fname = k.endsWith('_tf') ? k.replace(/_tf$/, '.tf') : k;
            files[fname] = v;
          }
        }
        return Object.keys(files).length > 0 ? files : null;
      }
      return null;
    } catch {
      return null;
    }
  },

  async getAIStatus(): Promise<{
    available: boolean;
    model?: string;
    models_found?: string[];
    message?: string;
  }> {
    try {
      const response = await fetch('/api/ai/status');
      if (!response.ok) {
        return { available: false, message: 'Ollama service offline' };
      }
      return response.json();
    } catch {
      return { available: false, message: 'Backend unreachable' };
    }
  },

  async generateArchitectureWithAI(prompt: string, region: string = 'ap-south-1'): Promise<{
    success: boolean;
    nodes: ResourceNode[];
    connections: Connection[];
    explanation?: string;
    warnings?: string[];
    model_used?: string;
    error?: string;
  }> {
    try {
      const response = await fetch('/api/ai/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt, provider: 'aws', region }),
      });

      if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        const msg = err.detail?.message || err.detail || 'Ollama generation failed';
        return {
          success: false,
          nodes: [],
          connections: [],
          error: typeof msg === 'string' ? msg : JSON.stringify(msg),
        };
      }

      const data = await response.json();
      const arch = data.architecture || data;
      const converted = fromBackendArchitecture(arch);
      return {
        success: true,
        nodes: converted.nodes,
        connections: converted.connections,
        explanation: data.explanation,
        warnings: data.warnings,
        model_used: data.model_used,
      };
    } catch (e: any) {
      return {
        success: false,
        nodes: [],
        connections: [],
        error: e.message || 'Network error connecting to AI backend',
      };
    }
  },

  async getAIRecommendations(architectureId: number): Promise<{
    model_used?: string;
    summary?: string;
    recommendations?: Array<{
      category: string;
      title: string;
      description: string;
      effort?: string;
      impact?: string;
    }>;
  } | null> {
    try {
      const response = await fetch(`/api/architectures/${architectureId}/ai/recommendations`, {
        method: 'POST',
      });
      if (!response.ok) return null;
      return response.json();
    } catch {
      return null;
    }
  },

  async getAIAnalysis(architectureId: number): Promise<{
    model_used?: string;
    overall_score?: number;
    areas?: Array<{
      area: string;
      score: number;
      findings: string[];
      recommendations: string[];
    }>;
  } | null> {
    try {
      const response = await fetch(`/api/architectures/${architectureId}/ai/analyze`, {
        method: 'POST',
      });
      if (!response.ok) return null;
      return response.json();
    } catch {
      return null;
    }
  },
};
