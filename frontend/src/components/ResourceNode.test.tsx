import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ReactFlowProvider } from 'reactflow';
import { ResourceNode } from './ResourceNode';

const makeNodeProps = (type: string, label: string, providerType: string) => ({
  id: 'test-1',
  type: 'resourceNode',
  data: {
    label,
    type,
    providerType,
    properties: { instance_type: 't3.medium' },
    onDelete: () => {},
  },
  selected: false,
  isConnectable: true,
  xPos: 0,
  yPos: 0,
  zIndex: 0,
  dragging: false,
});

const renderNode = (type: string, label: string, providerType: string) =>
  render(
    <ReactFlowProvider>
      <ResourceNode {...(makeNodeProps(type, label, providerType) as any)} />
    </ReactFlowProvider>
  );

describe('ResourceNode', () => {
  it('renders the node label', () => {
    renderNode('compute', 'Web Server', 'aws_instance');
    expect(screen.getByText('Web Server')).toBeInTheDocument();
  });

  it('renders the provider type', () => {
    renderNode('compute', 'Web Server', 'aws_instance');
    expect(screen.getByText('aws_instance')).toBeInTheDocument();
  });

  it('renders instance type from properties', () => {
    renderNode('compute', 'Web Server', 'aws_instance');
    expect(screen.getByText('t3.medium')).toBeInTheDocument();
  });

  it('renders the correct node type label', () => {
    renderNode('storage', 'My Bucket', 'aws_s3_bucket');
    expect(screen.getByText('My Bucket')).toBeInTheDocument();
    expect(screen.getByText('aws_s3_bucket')).toBeInTheDocument();
  });

  it('renders delete button', () => {
    renderNode('network', 'VPC', 'aws_vpc');
    expect(screen.getByTitle('Delete Node')).toBeInTheDocument();
  });

  it('renders IAM Role security properties without hardcoded EC2 IP', () => {
    render(
      <ReactFlowProvider>
        <ResourceNode
          {...({
            id: 'iam-1',
            type: 'resourceNode',
            data: {
              label: 'IAM Role',
              type: 'identity',
              providerType: 'aws_iam_role',
              properties: { service: 'ec2.amazonaws.com', role_policy: 'AmazonEC2ReadOnlyAccess' },
              onDelete: () => {},
            },
            selected: false,
            isConnectable: true,
            xPos: 0,
            yPos: 0,
            zIndex: 0,
            dragging: false,
          } as any)}
        />
      </ReactFlowProvider>
    );
    expect(screen.getByText('IAM Role')).toBeInTheDocument();
    expect(screen.getByText('aws_iam_role')).toBeInTheDocument();
    expect(screen.getByText('ec2.amazonaws.com')).toBeInTheDocument();
    expect(screen.queryByText('192.168.1.100')).not.toBeInTheDocument();
  });

  it('renders application source badge when configured', () => {
    render(
      <ReactFlowProvider>
        <ResourceNode
          {...({
            id: 'ec2-app',
            type: 'resourceNode',
            data: {
              label: 'App Server',
              type: 'compute',
              providerType: 'aws_instance',
              properties: { instance_type: 't3.medium', docker_image: 'nginx:alpine' },
              onDelete: () => {},
            },
            selected: false,
            isConnectable: true,
            xPos: 0,
            yPos: 0,
            zIndex: 0,
            dragging: false,
          } as any)}
        />
      </ReactFlowProvider>
    );
    expect(screen.getByText('nginx:alpine')).toBeInTheDocument();
  });
});
