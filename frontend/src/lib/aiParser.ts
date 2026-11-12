import type { ResourceNode, Connection, ResourceKind, NodePosition } from '@/types';
import { RESOURCE_CATALOG } from '@/data/resourceCatalog';

interface ParsedResource {
  kind: ResourceKind;
  name?: string;
}

interface ParsedBlueprint {
  resources: ParsedResource[];
  connections: [number, number][];
}

const KIND_KEYWORDS: { kind: ResourceKind; words: string[] }[] = [
  { kind: 'vpc', words: ['vpc', 'network', 'virtual private cloud'] },
  { kind: 'subnet', words: ['subnet', 'subnets', 'private subnet', 'public subnet'] },
  { kind: 'alb', words: ['load balancer', 'alb', 'load balancing', 'lb', 'application load balancer'] },
  { kind: 'cloudfront', words: ['cloudfront', 'cdn', 'content delivery', 'edge'] },
  { kind: 'ec2', words: ['ec2', 'instance', 'server', 'virtual machine', 'vm', 'web server', 'windows server', 'ubuntu server', 'linux server'] },
  { kind: 'asg', words: ['auto scaling', 'autoscaling', 'asg', 'scaling group', 'scale'] },
  { kind: 'lambda', words: ['lambda', 'function', 'serverless', 'faas'] },
  { kind: 'rds', words: ['rds', 'database', 'db', 'postgres', 'postgresql', 'mysql', 'mariadb', 'relational'] },
  { kind: 's3', words: ['s3', 'bucket', 'object storage', 'storage bucket'] },
  { kind: 'iam', words: ['iam', 'role', 'permission', 'identity'] },
  { kind: 'security_group', words: ['security group', 'security-group', 'sg', 'firewall'] },
  { kind: 'dynamodb', words: ['dynamodb', 'dynamo', 'nosql', 'document db', 'key-value'] },
  { kind: 'elasticache', words: ['elasticache', 'redis', 'memcached', 'cache'] },
  { kind: 'sqs', words: ['sqs', 'queue', 'message queue'] },
  { kind: 'sns', words: ['sns', 'topic', 'pubsub', 'notification', 'notifications'] },
  { kind: 'apigateway', words: ['api gateway', 'apigateway', 'rest api', 'http api'] },
  { kind: 'igw', words: ['internet gateway', 'igw', 'gateway'] },
  { kind: 'nat_gateway', words: ['nat gateway', 'nat', 'nat-gateway'] },
];

function detectKinds(text: string): ParsedResource[] {
  const lower = text.toLowerCase();
  const found: ParsedResource[] = [];
  const used = new Set<string>();

  for (const { kind, words } of KIND_KEYWORDS) {
    for (const w of words) {
      if (lower.includes(w) && !used.has(kind)) {
        used.add(kind);
        found.push({ kind, name: RESOURCE_CATALOG[kind].label });
        break;
      }
    }
  }

  const addKind = (kind: ResourceKind) => {
    if (!used.has(kind)) {
      used.add(kind);
      found.push({ kind, name: RESOURCE_CATALOG[kind].label });
    }
  };

  const isStaticSite = /\b(static (website|site)|landing page|portfolio site)\b/.test(lower);
  const isServerless = /\b(serverless|lambda function|faas)\b/.test(lower);
  const isWebWorkload = /\b(web app|web application|website|online store|e-commerce|backend|application|api)\b/.test(lower);

  if (isStaticSite) {
    addKind('s3');
    addKind('cloudfront');
  } else if (isWebWorkload && !isServerless && !used.has('ec2') && !used.has('asg')) {
    addKind('ec2');
  }

  if (isServerless) addKind('lambda');
  if (/\b(file uploads?|object storage|store files|media storage)\b/.test(lower)) addKind('s3');

  if (found.some(({ kind }) => ['ec2', 'asg', 'rds', 'alb'].includes(kind))) {
    addKind('vpc');
    addKind('subnet');
  }

  found.sort((a, b) => {
    const order: ResourceKind[] = ['vpc', 'subnet'];
    return (order.indexOf(a.kind) === -1 ? order.length : order.indexOf(a.kind))
      - (order.indexOf(b.kind) === -1 ? order.length : order.indexOf(b.kind));
  });

  return found;
}

function inferConnections(resources: ParsedResource[]): [number, number][] {
  const conns: [number, number][] = [];
  const kinds = resources.map((r) => r.kind);
  const albIdx = kinds.indexOf('alb');

  // subnet -> vpc
  const vpcIdx = kinds.indexOf('vpc');
  kinds.forEach((k, i) => {
    if (k === 'subnet' && vpcIdx >= 0) conns.push([i, vpcIdx]);
  });

  // compute/db -> subnet
  const subnetIdx = kinds.indexOf('subnet');
  kinds.forEach((k, i) => {
    if ((k === 'ec2' || k === 'rds' || k === 'asg') && subnetIdx >= 0) {
      conns.push([i, subnetIdx]);
    }
  });
  if (albIdx >= 0 && subnetIdx >= 0) conns.push([albIdx, subnetIdx]);

  // alb -> ec2/asg/lambda
  if (albIdx >= 0) {
    kinds.forEach((k, i) => {
      if (k === 'ec2' || k === 'asg' || k === 'lambda') conns.push([albIdx, i]);
    });
  }

  // cloudfront -> alb
  const cfIdx = kinds.indexOf('cloudfront');
  if (cfIdx >= 0 && albIdx >= 0) {
    conns.push([cfIdx, albIdx]);
  } else if (cfIdx >= 0) {
    // cloudfront -> first s3 or ec2
    const target = kinds.findIndex((k) => k === 's3' || k === 'ec2');
    if (target >= 0) conns.push([cfIdx, target]);
  }

  // ec2/asg/lambda -> rds
  const rdsIdx = kinds.indexOf('rds');
  if (rdsIdx >= 0) {
    kinds.forEach((k, i) => {
      if (k === 'ec2' || k === 'asg' || k === 'lambda') conns.push([i, rdsIdx]);
    });
  }

  // iam -> ec2/asg/lambda (first compute)
  const iamIdx = kinds.indexOf('iam');
  if (iamIdx >= 0) {
    const target = kinds.findIndex((k) => k === 'ec2' || k === 'asg' || k === 'lambda');
    if (target >= 0) conns.push([iamIdx, target]);
  }

  return conns;
}

export function parsePrompt(text: string): ParsedBlueprint {
  const resources = detectKinds(text);
  const connections = inferConnections(resources);
  return { resources, connections };
}

let idCounter = 0;
function genId(): string {
  idCounter += 1;
  return `node_${Date.now()}_${idCounter}`;
}

export function blueprintToGraph(
  blueprint: ParsedBlueprint,
  basePosition: NodePosition = { x: 80, y: 80 }
): { nodes: ResourceNode[]; connections: Connection[] } {
  const COL_W = 220;
  const ROW_H = 140;
  const cols = 4;

  const nodes: ResourceNode[] = blueprint.resources.map((r, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const meta = RESOURCE_CATALOG[r.kind];
    const config: Record<string, string | number | boolean> = {};
    for (const f of meta.configFields) {
      config[f.key] = f.default;
    }
    return {
      id: genId(),
      kind: r.kind,
      name: r.name ?? meta.label,
      position: {
        x: basePosition.x + col * COL_W,
        y: basePosition.y + row * ROW_H,
      },
      config,
    };
  });

  const connections: Connection[] = blueprint.connections.map(([from, to], i) => ({
    id: `conn_${Date.now()}_${i}`,
    from: nodes[from]?.id ?? '',
    to: nodes[to]?.id ?? '',
  })).filter((c) => c.from && c.to);

  return { nodes, connections };
}

export function parseToGraph(
  text: string,
  basePosition?: NodePosition
): { nodes: ResourceNode[]; connections: Connection[] } {
  return blueprintToGraph(parsePrompt(text), basePosition);
}
