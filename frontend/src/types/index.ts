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

export interface Architecture {
  version: string;
  provider: string;
  region: string;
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
