import type { ResourceNode } from '@/types';

export interface TimeEstimate {
  deploySec: number;
  destroySec: number;
  deployMin: number;
  destroyMin: number;
  deployTimeStr: string;
  destroyTimeStr: string;
  bottleneck: string | null;
  reasons: string[];
}

/**
 * Calculates accurate real-world AWS provisioning and destruction estimates
 * based on the specific resource types present in the architecture.
 */
export function estimateDeploymentTimes(
  nodes: ResourceNode[] = [],
  fallbackCount: number = 0
): TimeEstimate {
  const safeNodes = Array.isArray(nodes) ? nodes : [];
  const kinds = new Set(safeNodes.map((n) => n?.kind || (n as any)?.type || '').filter(Boolean));
  const reasons: string[] = [];

  const hasEks = kinds.has('eks');
  const hasRds = kinds.has('rds');
  const hasS3 = kinds.has('s3');
  const hasNat = kinds.has('nat_gateway');
  const hasAlb = kinds.has('alb');
  const hasAsg = kinds.has('asg');
  const hasEc2 = kinds.has('ec2');
  const hasEcs = kinds.has('ecs');

  let deploySec = 35; // Base VPC + routing overhead
  let destroySec = 25;
  let bottleneck: string | null = null;
  let deployTimeStr = '~1 min';
  let destroyTimeStr = '~1 min';

  if (hasEks) {
    deploySec = 600; // 10 min
    destroySec = 360; // 6 min
    deployTimeStr = '9–12 min';
    destroyTimeStr = '5–8 min';
    bottleneck = 'EKS Kubernetes Cluster';
    reasons.push('AWS EKS control plane provisioning takes ~8–10 min');
  } else if (hasRds) {
    deploySec = 330; // 5.5 min
    destroySec = 240; // 4 min
    deployTimeStr = '4–6 min';
    destroyTimeStr = '3–5 min';
    bottleneck = 'RDS Database';
    reasons.push('AWS RDS instance creation & storage allocation takes ~4–6 min');
    reasons.push('RDS teardown & final flush takes ~3–5 min');
  } else if (hasNat) {
    deploySec = 210; // 3.5 min
    destroySec = 120; // 2 min
    deployTimeStr = '3–4 min';
    destroyTimeStr = '2–3 min';
    bottleneck = 'NAT Gateway';
    reasons.push('AWS NAT Gateway allocation takes ~3 min');
  } else if (hasAlb) {
    deploySec = 160; // 2.5 min
    destroySec = 100; // 1.5 min
    deployTimeStr = '2–3 min';
    destroyTimeStr = '1–2 min';
    bottleneck = 'Application Load Balancer';
    reasons.push('AWS ALB DNS propagation & health checks take ~2–3 min');
  } else if (hasEcs || hasAsg) {
    deploySec = 120; // 2 min
    destroySec = 75;
    deployTimeStr = '1–2 min';
    destroyTimeStr = '~1 min';
    bottleneck = hasEcs ? 'ECS Service' : 'Auto Scaling Group';
  } else if (hasEc2) {
    deploySec = 80;
    destroySec = 45;
    deployTimeStr = '1–2 min';
    destroyTimeStr = '< 1 min';
    bottleneck = 'EC2 Instance';
  } else if (hasS3) {
    // An S3 canvas node generates several AWS resources (bucket, encryption,
    // public access block, and optional versioning), plus Terraform plan/apply.
    deploySec = 60;
    destroySec = 35;
    deployTimeStr = '~1 min';
    destroyTimeStr = '< 1 min';
    bottleneck = 'S3 bucket configuration';
  } else {
    const count = nodes.length || fallbackCount || 1;
    deploySec = Math.max(30, count * 20);
    destroySec = Math.max(20, count * 15);
    deployTimeStr = deploySec > 60 ? `~${Math.ceil(deploySec / 60)} min` : '< 1 min';
    destroyTimeStr = destroySec > 60 ? `~${Math.ceil(destroySec / 60)} min` : '< 1 min';
  }

  // Account for secondary resources if both RDS and ALB are present
  if (hasRds && hasAlb) {
    deploySec = Math.max(deploySec, 360);
    destroySec = Math.max(destroySec, 270);
    deployTimeStr = '5–7 min';
    destroyTimeStr = '3–5 min';
  }

  return {
    deploySec,
    destroySec,
    deployMin: Math.ceil(deploySec / 60),
    destroyMin: Math.ceil(destroySec / 60),
    deployTimeStr,
    destroyTimeStr,
    bottleneck,
    reasons,
  };
}
