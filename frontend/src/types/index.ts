export interface Position {
  x: number;
  y: number;
}

export interface Resource {
  id: string;
  type: string;
  provider_type: string;
  name: string;
  properties: Record<string, unknown>;
  position: Position;
}

export interface Connection {
  id: string;
  from: string;
  to: string;
  relationship: string;
}

export interface ApplicationMetadata {
  name: string;
  container_image?: string;
  git_repo?: string;
  app_port?: number;
}

export interface Architecture {
  version: string;
  provider: string;
  region: string;
  application?: ApplicationMetadata;
  resources: Resource[];
  connections: Connection[];
}

export interface ResourceNodeData {
  label: string;
  type: string;
  providerType: string;
  properties: Record<string, unknown>;
  onDelete: () => void;
}

// ============================================================
// Phase 2 Types
// ============================================================

export type Severity = 'error' | 'warning' | 'info';

export interface ValidationFinding {
  rule_id: string;
  severity: Severity;
  title: string;
  description: string;
  resource_id?: string;
  resource_name?: string;
}

export interface ValidationResult {
  valid: boolean;
  error_count: number;
  warning_count: number;
  info_count: number;
  findings: ValidationFinding[];
  can_generate_terraform: boolean;
}

export interface ResourceCostEstimate {
  resource_id: string;
  resource_name: string;
  resource_type: string;
  category: string;
  monthly_cost_usd: number;
  description: string;
}

export interface CostEstimate {
  provider: string;
  region: string;
  currency: string;
  monthly_estimate: number;
  disclaimer: string;
  resources: ResourceCostEstimate[];
  categories: Record<string, number>;
}

export interface TerraformFiles {
  main_tf: string;
  variables_tf: string;
  outputs_tf: string;
  providers_tf: string;
  versions_tf: string;
}

export interface TerraformResult {
  architecture_id?: number;
  files: TerraformFiles;
  formatted: boolean;
  validated: boolean;
  validation_output: string;
  terraform_available: boolean;
  error?: string;
}

export interface AIAnalysisArea {
  area: string;
  finding: string;
  severity: string;
  suggestion: string;
}

export interface AIAnalysisResult {
  model_used: string;
  analysis_areas: AIAnalysisArea[];
  summary: string;
}

export interface AIRecommendation {
  rule_id?: string;
  title: string;
  description: string;
  priority: string;
}

export interface AIRecommendationsResult {
  model_used: string;
  recommendations: AIRecommendation[];
  summary: string;
}

export interface AIArchitectureProposal {
  model_used: string;
  prompt: string;
  architecture: Architecture;
  explanation: string;
  warnings: string[];
}

export interface AIStatusResponse {
  available: boolean;
  model?: string;
  models_found: string[];
  message: string;
}

// ============================================================
// Phase 3 Types - Deployment
// ============================================================

export interface Deployment {
  id: number;
  architecture_id: number;
  mode: 'generate_only' | 'deploy';
  status: 'queued' | 'running' | 'security_scan' | 'plan_ready' | 'awaiting_approval' | 'applying' | 'completed' | 'failed' | 'cancelled';
  application_name?: string;
  container_image?: string;
  approval_status: 'pending' | 'approved' | 'rejected';
  plan_summary?: { to_create: number; to_modify: number; to_destroy: number };
  apply_status?: string;
  error_message?: string;
  terraform_outputs?: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface TerraformGeneration {
  id: number;
  architecture_id: number;
  terraform_files: Record<string, string>;
  fmt_valid: boolean;
  validate_valid: boolean;
  checkov_passed?: boolean;
  checkov_findings: CheckovFinding[];
  created_at: string;
}

export interface CheckovFinding {
  check_id: string;
  severity: string;
  resource: string;
  message: string;
}

export interface AWSCredentials {
  accessKeyId: string;
  secretAccessKey: string;
  region?: string;
  sessionToken?: string;
}

