export type ResourceKind =
  | 'vpc'
  | 'subnet'
  | 'ec2'
  | 'rds'
  | 'alb'
  | 'asg'
  | 'lambda'
  | 's3'
  | 'cloudfront'
  | 'iam'
  | 'security_group'
  | 'dynamodb'
  | 'elasticache'
  | 'sqs'
  | 'sns'
  | 'apigateway'
  | 'igw'
  | 'nat_gateway'
  | 'ecs'
  | 'eks'
  | 'ecr'
  | 'cloudwatch'
  | 'route53'
  | 'secrets_manager'
  | 'cognito'
  | 'kinesis'
  | 'waf'
  | 'elasticsearchservice';

export interface NodePosition {
  x: number;
  y: number;
}

export interface ResourceNode {
  id: string;
  kind: ResourceKind;
  name: string;
  position: NodePosition;
  config: Record<string, string | number | boolean>;
}

export interface Connection {
  id: string;
  from: string;
  to: string;
  label?: string;
}

export interface ConfigOption {
  label: string;
  value: string;
  group?: string;
}

export interface ConfigField {
  key: string;
  label: string;
  type: 'select' | 'text' | 'number' | 'boolean' | 'textarea' | 'password';
  options?: ConfigOption[];
  default: string | number | boolean;
  help?: string;
}

export interface ResourceMeta {
  kind: ResourceKind;
  label: string;
  category: 'networking' | 'compute' | 'database' | 'storage' | 'security';
  description: string;
  icon: string;
  accent: string;
  configFields: ConfigField[];
  baseMonthlyCost: number;
  costUnit?: string;
}

export interface ValidationIssue {
  id: string;
  severity: 'error' | 'warning' | 'info';
  message: string;
  resourceId?: string;
}

export interface CostLine {
  resourceId: string;
  name: string;
  kind: ResourceKind;
  monthlyCost: number;
}

export interface SecurityFinding {
  id: string;
  severity: 'critical' | 'high' | 'medium' | 'low';
  rule: string;
  message: string;
  resourceId?: string;
}

export interface CanvasSnapshot {
  nodes: ResourceNode[];
  connections: Connection[];
}

export interface Project {
  id: string;
  name: string;
  nodes: ResourceNode[];
  connections: Connection[];
  provider: string;
  region: string;
  backendArchitectureId?: number;
}

export type StarterTemplateId = 'blank' | 'basic' | 'threetier';
