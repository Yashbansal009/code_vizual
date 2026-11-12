import type {
  ResourceNode,
  Connection,
  CostLine,
  ValidationIssue,
  SecurityFinding,
} from '@/types';
import {
  EC2_COSTS,
  EC2_COSTS_BY_REGION,
  RDS_COSTS,
  RDS_COSTS_BY_REGION,
  RDS_STORAGE_COSTS_BY_REGION,
} from '@/data/resourceCatalog';

export function calculateCost(
  nodes: ResourceNode[],
  connections: Connection[],
  region = 'us-east-1'
): { lines: CostLine[]; total: number; pricingRegion: string } {
  const pricingRegion = region in EC2_COSTS_BY_REGION ? region : 'us-east-1';
  const ec2Costs = EC2_COSTS_BY_REGION[pricingRegion] ?? EC2_COSTS;
  const rdsCosts = RDS_COSTS_BY_REGION[pricingRegion] ?? RDS_COSTS;
  const rdsStorageCost = RDS_STORAGE_COSTS_BY_REGION[pricingRegion] ?? RDS_STORAGE_COSTS_BY_REGION['us-east-1'];

  const lines: CostLine[] = nodes.map((node) => {
    let cost = 0;
    switch (node.kind) {
      case 'ec2': {
        const t = String(node.config.instance_type ?? 't3.micro');
        cost = ec2Costs[t] ?? EC2_COSTS[t] ?? 30.37;
        break;
      }
      case 'rds': {
        const c = String(node.config.instance_class ?? 'db.t3.micro');
        cost = rdsCosts[c] ?? RDS_COSTS[c] ?? 13.14;
        const multiAzMultiplier = node.config.multi_az ? 2 : 1;
        cost *= multiAzMultiplier;
        const storage = Number(node.config.allocated_storage ?? 20);
        cost += storage * rdsStorageCost * multiAzMultiplier;
        break;
      }
      case 'asg': {
        const desired = Number(node.config.desired ?? 2);
        const t = String(node.config.instance_type ?? 't3.micro');
        cost = (ec2Costs[t] ?? EC2_COSTS[t] ?? 30.37) * desired;
        break;
      }
      case 'alb':
        cost = 18;
        break;
      case 'lambda':
        cost = 5;
        break;
      case 's3':
        cost = 2;
        break;
      case 'cloudfront':
        cost = 10;
        break;
      case 'dynamodb':
        cost = 2;
        break;
      case 'elasticache':
        cost = 14;
        break;
      case 'sqs':
        cost = 1;
        break;
      case 'sns':
        cost = 1;
        break;
      case 'apigateway':
        cost = 3.5;
        break;
      case 'nat_gateway':
        cost = 32;
        break;
      case 'security_group':
      case 'igw':
      case 'iam':
      case 'vpc':
      case 'subnet':
        cost = 0;
        break;
      default:
        cost = 0;
    }
    return {
      resourceId: node.id,
      name: node.name,
      kind: node.kind,
      monthlyCost: Math.round(cost * 100) / 100,
    };
  });

  const total = Math.round(lines.reduce((s, l) => s + l.monthlyCost, 0) * 100) / 100;
  return { lines, total, pricingRegion };
}

export function validateArchitecture(
  nodes: ResourceNode[],
  connections: Connection[]
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const ids = new Set(nodes.map((n) => n.id));
  const connFrom = new Map<string, Connection[]>();
  const connTo = new Map<string, Connection[]>();
  for (const c of connections) {
    if (!ids.has(c.from) || !ids.has(c.to)) continue;
    if (!connFrom.has(c.from)) connFrom.set(c.from, []);
    connFrom.get(c.from)!.push(c);
    if (!connTo.has(c.to)) connTo.set(c.to, []);
    connTo.get(c.to)!.push(c);
  }

  const hasKind = (k: string) => nodes.some((n) => n.kind === k);
  const ofKind = (k: string) => nodes.filter((n) => n.kind === k);
  const hasConnection = (nodeId: string) =>
    (connFrom.get(nodeId)?.length ?? 0) > 0 || (connTo.get(nodeId)?.length ?? 0) > 0;

  // VPC check
  if (nodes.length > 0 && !hasKind('vpc')) {
    issues.push({
      id: 'no-vpc',
      severity: 'warning',
      message: 'No VPC defined. Resources outside a VPC have limited networking.',
    });
  }

  // Subnets should be in a VPC
  const subnets = ofKind('subnet');
  for (const s of subnets) {
    const connectedVpc = (connFrom.get(s.id) ?? []).some((c) => {
      const target = nodes.find((n) => n.id === c.to);
      return target?.kind === 'vpc';
    }) || (connTo.get(s.id) ?? []).some((c) => {
      const source = nodes.find((n) => n.id === c.from);
      return source?.kind === 'vpc';
    });
    if (!connectedVpc) {
      issues.push({
        id: `subnet-no-vpc-${s.id}`,
        severity: 'warning',
        message: `Subnet "${s.name}" is not connected to a VPC.`,
        resourceId: s.id,
      });
    }
  }

  // EC2/RDS should be in a subnet
  for (const n of nodes) {
    if (n.kind === 'ec2' || n.kind === 'rds') {
      const connectedToSubnet =
        (connFrom.get(n.id) ?? []).some((c) => {
          return nodes.find((m) => m.id === c.to)?.kind === 'subnet';
        }) ||
        (connTo.get(n.id) ?? []).some((c) => {
          return nodes.find((m) => m.id === c.from)?.kind === 'subnet';
        });
      if (!connectedToSubnet) {
        issues.push({
          id: `${n.kind}-no-subnet-${n.id}`,
          severity: 'error',
          message: `${n.kind === 'ec2' ? 'EC2 instance' : 'RDS database'} "${n.name}" must be connected to a Subnet.`,
          resourceId: n.id,
        });
      }
    }
  }

  // RDS should be connected to at least one compute resource
  for (const db of ofKind('rds')) {
    const connectedToCompute =
      (connFrom.get(db.id) ?? []).some((c) => {
        const t = nodes.find((n) => n.id === c.to);
        return t?.kind === 'ec2' || t?.kind === 'asg' || t?.kind === 'lambda';
      }) ||
      (connTo.get(db.id) ?? []).some((c) => {
        const t = nodes.find((n) => n.id === c.from);
        return t?.kind === 'ec2' || t?.kind === 'asg' || t?.kind === 'lambda';
      });
    if (!connectedToCompute) {
      issues.push({
        id: `db-disconnected-${db.id}`,
        severity: 'warning',
        message: `Database "${db.name}" is not connected to any compute resource.`,
        resourceId: db.id,
      });
    }
  }

  // ALB should have targets
  for (const alb of ofKind('alb')) {
    const hasTarget =
      (connFrom.get(alb.id) ?? []).length > 0 ||
      (connTo.get(alb.id) ?? []).some((c) => {
        const t = nodes.find((n) => n.id === c.from);
        return t?.kind === 'cloudfront';
      });
    if (!hasTarget) {
      issues.push({
        id: `alb-no-target-${alb.id}`,
        severity: 'warning',
        message: `Load Balancer "${alb.name}" has no target resources.`,
        resourceId: alb.id,
      });
    }
  }

  // Disconnected nodes
  for (const n of nodes) {
    if (n.kind === 'iam' || n.kind === 's3') continue;
    if (!hasConnection(n.id)) {
      issues.push({
        id: `disconnected-${n.id}`,
        severity: 'warning',
        message: `"${n.name}" is not connected to anything.`,
        resourceId: n.id,
      });
    }
  }

  // Circular dependencies
  const visited = new Set<string>();
  const recStack = new Set<string>();
  const adj = new Map<string, string[]>();
  for (const c of connections) {
    if (!ids.has(c.from) || !ids.has(c.to)) continue;
    if (!adj.has(c.from)) adj.set(c.from, []);
    adj.get(c.from)!.push(c.to);
  }
  const dfs = (id: string, path: string[]): boolean => {
    visited.add(id);
    recStack.add(id);
    for (const next of adj.get(id) ?? []) {
      if (!visited.has(next)) {
        if (dfs(next, [...path, next])) return true;
      } else if (recStack.has(next)) {
        issues.push({
          id: `cycle-${next}`,
          severity: 'error',
          message: `Circular dependency detected involving "${nodes.find((n) => n.id === next)?.name ?? next}".`,
          resourceId: next,
        });
        return true;
      }
    }
    recStack.delete(id);
    return false;
  };
  for (const n of nodes) {
    if (!visited.has(n.id)) dfs(n.id, [n.id]);
  }

  return issues;
}

const SECURITY_RULES: {
  rule: string;
  severity: SecurityFinding['severity'];
  message: string;
  check: (n: ResourceNode) => boolean;
}[] = [
  {
    rule: 'CKV_AWS_7',
    severity: 'high',
    message: 'RDS instance should have encryption at rest enabled',
    check: (n) =>
      n.kind === 'rds' && n.config.multi_az !== true && !n.config.encrypted,
  },
  {
    rule: 'CKV_AWS_17',
    severity: 'high',
    message: 'RDS should not be publicly accessible',
    check: (n) => n.kind === 'rds' && n.config.public !== false,
  },
  {
    rule: 'CKV_AWS_79',
    severity: 'medium',
    message: 'RDS should have deletion protection enabled',
    check: (n) => n.kind === 'rds' && !n.config.deletion_protection,
  },
  {
    rule: 'CKV_AWS_135',
    severity: 'medium',
    message: 'RDS should have backup retention of at least 7 days',
    check: (n) =>
      n.kind === 'rds' && Number(n.config.backup_retention ?? 0) < 7,
  },
  {
    rule: 'CKV_AWS_126',
    severity: 'low',
    message: 'S3 bucket should have versioning enabled',
    check: (n) => n.kind === 's3' && n.config.versioning !== true,
  },
  {
    rule: 'CKV_AWS_18',
    severity: 'medium',
    message: 'S3 bucket should have server-side encryption enabled',
    check: (n) => n.kind === 's3' && !n.config.encryption,
  },
  {
    rule: 'CKV_AWS_337',
    severity: 'low',
    message: 'S3 bucket should restrict public access',
    check: (n) => n.kind === 's3' && n.config.public_access !== false,
  },
  {
    rule: 'CKV_AWS_88',
    severity: 'medium',
    message: 'Lambda function should have reserved concurrency limit',
    check: (n) =>
      n.kind === 'lambda' && !n.config.reserved_concurrency,
  },
  {
    rule: 'CKV_AWS_117',
    severity: 'low',
    message: 'Lambda should not have environment variables in plaintext',
    check: (n) =>
      n.kind === 'lambda' && !!n.config.env_vars && !n.config.kms_key,
  },
  {
    rule: 'CKV_AWS_79_EC2',
    severity: 'medium',
    message: 'EC2 instance should not use a public IP by default',
    check: (n) => n.kind === 'ec2' && n.config.public_ip !== false,
  },
];

export function runSecurityScan(nodes: ResourceNode[]): SecurityFinding[] {
  const findings: SecurityFinding[] = [];
  for (const n of nodes) {
    for (const rule of SECURITY_RULES) {
      try {
        if (rule.check(n)) {
          findings.push({
            id: `${rule.rule}-${n.id}`,
            severity: rule.severity,
            rule: rule.rule,
            message: rule.message,
            resourceId: n.id,
          });
        }
      } catch {
        // skip
      }
    }
  }
  return findings;
}
