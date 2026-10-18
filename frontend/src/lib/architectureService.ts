import type { ResourceNode, Connection } from '@/types';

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
    vpc:                 { type: 'networking',     provider_type: 'aws_vpc' },
    subnet:              { type: 'networking',     provider_type: 'aws_subnet' },
    igw:                 { type: 'networking',     provider_type: 'aws_internet_gateway' },
    nat_gateway:         { type: 'networking',     provider_type: 'aws_nat_gateway' },
    alb:                 { type: 'load_balancer',  provider_type: 'aws_lb' },
    apigateway:          { type: 'networking',     provider_type: 'aws_apigatewayv2_api' },
    cloudfront:          { type: 'networking',     provider_type: 'aws_cloudfront_distribution' },
    route53:             { type: 'networking',     provider_type: 'aws_route53_zone' },
    // Compute
    ec2:                 { type: 'compute',        provider_type: 'aws_instance' },
    asg:                 { type: 'compute',        provider_type: 'aws_autoscaling_group' },
    lambda:              { type: 'compute',        provider_type: 'aws_lambda_function' },
    ecs:                 { type: 'compute',        provider_type: 'aws_ecs_service' },
    eks:                 { type: 'compute',        provider_type: 'aws_eks_cluster' },
    ecr:                 { type: 'compute',        provider_type: 'aws_ecr_repository' },
    // Messaging
    sqs:                 { type: 'compute',        provider_type: 'aws_sqs_queue' },
    sns:                 { type: 'compute',        provider_type: 'aws_sns_topic' },
    kinesis:             { type: 'compute',        provider_type: 'aws_kinesis_stream' },
    // Database
    rds:                 { type: 'database',       provider_type: 'aws_rds_instance' },
    dynamodb:            { type: 'database',       provider_type: 'aws_dynamodb_table' },
    elasticache:         { type: 'database',       provider_type: 'aws_elasticache_cluster' },
    elasticsearchservice:{ type: 'database',       provider_type: 'aws_opensearch_domain' },
    // Storage
    s3:                  { type: 'storage',        provider_type: 'aws_s3_bucket' },
    // Security
    iam:                 { type: 'security',       provider_type: 'aws_iam_role' },
    security_group:      { type: 'security',       provider_type: 'aws_security_group' },
    cognito:             { type: 'security',       provider_type: 'aws_cognito_user_pool' },
    secrets_manager:     { type: 'security',       provider_type: 'aws_secretsmanager_secret' },
    waf:                 { type: 'security',       provider_type: 'aws_wafv2_web_acl' },
    cloudwatch:          { type: 'security',       provider_type: 'aws_cloudwatch_metric_alarm' },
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
    } else if (node.kind === 'ec2') {
      properties.instance_type = properties.instance_type || 't3.micro';
      properties.ami = properties.ami || 'ami-0c55b159cbfafe1f0';
      properties.app_port = 80;
    } else if (node.kind === 'alb') {
      properties.port = Number(properties.port || 80);
      properties.protocol = properties.protocol || 'HTTP';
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

  async destroyDeployment(deploymentId: number, credentials: AWSCredentials): Promise<{ ok: boolean; error?: string; output?: string }> {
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
};
