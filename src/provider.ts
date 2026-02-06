/**
 * mcpops Provider Interface
 *
 * The core contract every MCP gateway provider implements.
 * Providers adapt the mcpops command model to specific gateway backends.
 */

// --- Capability declaration ---

export interface ProviderCapabilities {
  canFederate: boolean;
  canBridge: boolean;
  canDiscover: boolean;
  supportsAuth: boolean;
  supportsNamespaces: boolean;
}

// --- Instance types ---

export interface InstanceConfig {
  name: string;
  provider: string;
  url: string;
  auth?: AuthConfig;
  metadata?: Record<string, unknown>;
}

export interface AuthConfig {
  type: "api-key" | "bearer" | "basic" | "none";
  key?: string;
  username?: string;
  password?: string;
}

export type InstanceState = "connected" | "disconnected" | "error" | "unknown";

export interface InstanceStatus {
  name: string;
  provider: string;
  url: string;
  state: InstanceState;
  uptime?: number;
  toolCount?: number;
  peerCount?: number;
  error?: string;
  details?: Record<string, unknown>;
}

export interface Instance {
  config: InstanceConfig;
  state: InstanceState;
}

// --- Tool types ---

export interface Tool {
  name: string;
  description: string;
  inputSchema?: Record<string, unknown>;
}

export interface ToolResult {
  success: boolean;
  output: unknown;
  error?: string;
}

// --- Health types ---

export interface HealthResult {
  healthy: boolean;
  latencyMs: number;
  details?: Record<string, unknown>;
}

// --- Federation types ---

export interface Peer {
  id: string;
  name?: string;
  url: string;
  status: "connected" | "disconnected" | "error";
  toolCount?: number;
}

// --- Discovery types ---

export interface DiscoveredNode {
  path: string;
  type: string;
  name?: string;
  children?: DiscoveredNode[];
  metadata?: Record<string, unknown>;
}

// --- Abstract Provider ---

export abstract class Provider {
  abstract readonly name: string;
  abstract readonly version: string;
  abstract readonly capabilities: ProviderCapabilities;

  /** Connect to a gateway instance */
  abstract connect(config: InstanceConfig): Promise<void>;

  /** Disconnect from a gateway instance */
  abstract disconnect(instanceId: string): Promise<void>;

  /** Check health of an instance */
  abstract healthCheck(instanceId: string): Promise<HealthResult>;

  /** Get detailed status of an instance */
  abstract status(instanceId: string): Promise<InstanceStatus>;

  /** List all managed instances for this provider */
  abstract listInstances(): Instance[];

  /** List tools available on an instance */
  abstract listTools(instanceId: string): Promise<Tool[]>;

  /** Call a tool on an instance */
  abstract callTool(
    instanceId: string,
    tool: string,
    args: Record<string, unknown>,
  ): Promise<ToolResult>;

  /** Shut down all connections */
  abstract shutdown(): Promise<void>;

  // --- Optional federation methods ---

  addPeer?(
    instanceId: string,
    peerId: string,
    peerUrl: string,
  ): Promise<void>;

  removePeer?(instanceId: string, peerId: string): Promise<void>;

  listPeers?(instanceId: string): Promise<Peer[]>;

  // --- Optional discovery methods ---

  discover?(instanceId: string, scope?: string): Promise<DiscoveredNode[]>;
}
