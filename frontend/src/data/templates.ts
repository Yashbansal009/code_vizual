import type { ResourceNode, Connection, ResourceKind, StarterTemplateId } from '@/types';
import { RESOURCE_CATALOG } from '@/data/resourceCatalog';

let tc = 0;
function nid(): string {
  tc += 1;
  return `tpl_${Date.now()}_${tc}`;
}

function makeNode(
  kind: ResourceKind,
  name: string,
  x: number,
  y: number,
  configOverrides?: Record<string, string | number | boolean>
): ResourceNode {
  const config: Record<string, string | number | boolean> = {};
  for (const f of RESOURCE_CATALOG[kind].configFields) {
    config[f.key] = f.default;
  }
  if (configOverrides) Object.assign(config, configOverrides);
  return { id: nid(), kind, name, position: { x, y }, config };
}

export interface TemplateDef {
  id: StarterTemplateId;
  name: string;
  description: string;
  nodes: ResourceNode[];
  connections: Connection[];
}

export function buildTemplate(id: StarterTemplateId): TemplateDef {
  tc = 0;
  switch (id) {
    case 'blank':
      return { id, name: 'Blank', description: 'Start from an empty canvas', nodes: [], connections: [] };

    case 'basic': {
      const vpc = makeNode('vpc', 'Main VPC', 60, 200);
      const subnet = makeNode('subnet', 'Public Subnet', 300, 200, { public: true });
      const ec2 = makeNode('ec2', 'Web Server', 540, 160);
      const rds = makeNode('rds', 'Database', 540, 320, { engine: 'postgres' });
      const conns: Connection[] = [
        { id: nid(), from: subnet.id, to: vpc.id },
        { id: nid(), from: ec2.id, to: subnet.id },
        { id: nid(), from: rds.id, to: subnet.id },
        { id: nid(), from: ec2.id, to: rds.id },
      ];
      return {
        id,
        name: 'Basic Web App',
        description: 'A VPC with a public subnet, web server, and PostgreSQL database',
        nodes: [vpc, subnet, ec2, rds],
        connections: conns,
      };
    }

    case 'threetier': {
      const vpc = makeNode('vpc', 'Production VPC', 60, 260);
      const subnetPub = makeNode('subnet', 'Public Subnet', 300, 140, { public: true });
      const subnetPriv = makeNode('subnet', 'Private Subnet', 300, 300, { public: false });
      const alb = makeNode('alb', 'Load Balancer', 520, 80, { port: 443, protocol: 'HTTPS' });
      const asg = makeNode('asg', 'App Auto Scaling', 520, 220, { desired: 2, max_size: 4 });
      const ec2 = makeNode('ec2', 'Bastion Host', 520, 380);
      const rds = makeNode('rds', 'Primary DB', 760, 260, { engine: 'postgres', multi_az: true });
      const s3 = makeNode('s3', 'Static Assets', 760, 80);
      const conns: Connection[] = [
        { id: nid(), from: subnetPub.id, to: vpc.id },
        { id: nid(), from: subnetPriv.id, to: vpc.id },
        { id: nid(), from: alb.id, to: subnetPub.id },
        { id: nid(), from: asg.id, to: subnetPriv.id },
        { id: nid(), from: ec2.id, to: subnetPub.id },
        { id: nid(), from: rds.id, to: subnetPriv.id },
        { id: nid(), from: alb.id, to: asg.id },
        { id: nid(), from: asg.id, to: rds.id },
        { id: nid(), from: s3.id, to: alb.id },
      ];
      return {
        id,
        name: '3-Tier Architecture',
        description: 'Load balancer, auto-scaling app tier, and multi-AZ database with bastion access',
        nodes: [vpc, subnetPub, subnetPriv, alb, asg, ec2, rds, s3],
        connections: conns,
      };
    }

    default:
      return { id: 'blank', name: 'Blank', description: '', nodes: [], connections: [] };
  }
}

export const TEMPLATE_LIST: { id: StarterTemplateId; name: string; description: string }[] = [
  { id: 'blank', name: 'Blank Canvas', description: 'Start from scratch' },
  { id: 'basic', name: 'Basic Web App', description: 'VPC, subnet, web server, database' },
  { id: 'threetier', name: '3-Tier Architecture', description: 'ALB, auto-scaling, multi-AZ DB' },
];
