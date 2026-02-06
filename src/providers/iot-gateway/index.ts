/**
 * mcpops Provider: mcp-iot-gateway
 *
 * Manages mcp-iot-gateway instances via MCP protocol + HTTP health endpoint.
 * Supports federation (peer connections, bridging) and IoT device discovery.
 */

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import {
  Provider,
  type ProviderCapabilities,
  type InstanceConfig,
  type InstanceStatus,
  type Instance,
  type InstanceState,
  type Tool,
  type ToolResult,
  type HealthResult,
  type Peer,
  type DiscoveredNode,
} from "../../provider.js";

interface GatewayConnection {
  config: InstanceConfig;
  client: Client;
  transport: StreamableHTTPClientTransport;
  state: InstanceState;
  error?: string;
}

export class IoTGatewayProvider extends Provider {
  readonly name = "iot-gateway";
  readonly version = "0.1.0";
  readonly capabilities: ProviderCapabilities = {
    canFederate: true,
    canBridge: true,
    canDiscover: true,
    supportsAuth: true,
    supportsNamespaces: false,
  };

  private connections = new Map<string, GatewayConnection>();

  async connect(config: InstanceConfig): Promise<void> {
    if (this.connections.has(config.name)) {
      throw new Error(`Instance "${config.name}" already connected`);
    }

    const headers: Record<string, string> = {};
    if (config.auth?.type === "api-key" && config.auth.key) {
      headers["Authorization"] = `Bearer ${config.auth.key}`;
    }

    const transport = new StreamableHTTPClientTransport(new URL(config.url), {
      requestInit: { headers },
    });

    const client = new Client(
      { name: `mcpops-${config.name}`, version: "0.1.0" },
      { capabilities: {} },
    );

    const conn: GatewayConnection = {
      config,
      client,
      transport,
      state: "disconnected",
    };

    try {
      await client.connect(transport);
      conn.state = "connected";
    } catch (err) {
      conn.state = "error";
      conn.error = err instanceof Error ? err.message : String(err);
    }

    this.connections.set(config.name, conn);
  }

  async disconnect(instanceId: string): Promise<void> {
    const conn = this.getConnection(instanceId);
    try {
      await conn.client.close();
    } catch {
      // swallow close errors
    }
    conn.state = "disconnected";
    this.connections.delete(instanceId);
  }

  async healthCheck(instanceId: string): Promise<HealthResult> {
    const conn = this.getConnection(instanceId);
    const healthUrl = new URL(conn.config.url);
    healthUrl.pathname = "/health";

    const start = performance.now();
    try {
      const headers: Record<string, string> = {};
      if (conn.config.auth?.type === "api-key" && conn.config.auth.key) {
        headers["Authorization"] = `Bearer ${conn.config.auth.key}`;
      }

      const res = await fetch(healthUrl.toString(), {
        headers,
        signal: AbortSignal.timeout(5000),
      });
      const latencyMs = Math.round(performance.now() - start);
      const body = (await res.json()) as Record<string, unknown>;

      return {
        healthy: res.ok,
        latencyMs,
        details: body,
      };
    } catch (err) {
      return {
        healthy: false,
        latencyMs: Math.round(performance.now() - start),
        details: {
          error: err instanceof Error ? err.message : String(err),
        },
      };
    }
  }

  async status(instanceId: string): Promise<InstanceStatus> {
    const conn = this.getConnection(instanceId);
    const health = await this.healthCheck(instanceId);

    let toolCount: number | undefined;
    let peerCount: number | undefined;

    if (conn.state === "connected") {
      try {
        const tools = await conn.client.listTools();
        toolCount = tools.tools.length;
      } catch {
        // tools listing failed
      }

      try {
        const result = await this.callTool(instanceId, "gateway_list_peers", {});
        if (result.success && Array.isArray(result.output)) {
          peerCount = (result.output as unknown[]).length;
        }
      } catch {
        // peers listing failed
      }
    }

    return {
      name: instanceId,
      provider: this.name,
      url: conn.config.url,
      state: health.healthy ? "connected" : conn.state,
      toolCount,
      peerCount,
      error: conn.error,
      details: health.details,
    };
  }

  listInstances(): Instance[] {
    return Array.from(this.connections.values()).map((conn) => ({
      config: conn.config,
      state: conn.state,
    }));
  }

  async listTools(instanceId: string): Promise<Tool[]> {
    const conn = this.getConnection(instanceId);
    if (conn.state !== "connected") {
      throw new Error(`Instance "${instanceId}" is not connected`);
    }

    const result = await conn.client.listTools();
    return result.tools.map((t) => ({
      name: t.name,
      description: t.description ?? "",
      inputSchema: t.inputSchema as Record<string, unknown> | undefined,
    }));
  }

  async callTool(
    instanceId: string,
    tool: string,
    args: Record<string, unknown>,
  ): Promise<ToolResult> {
    const conn = this.getConnection(instanceId);
    if (conn.state !== "connected") {
      throw new Error(`Instance "${instanceId}" is not connected`);
    }

    try {
      const result = await conn.client.callTool({ name: tool, arguments: args });
      const content = result.content as Array<{ type: string; text?: string }>;
      const text = content
        .filter((c) => c.type === "text" && c.text)
        .map((c) => c.text)
        .join("\n");

      let output: unknown;
      try {
        output = JSON.parse(text);
      } catch {
        output = text;
      }

      return { success: !result.isError, output, error: result.isError ? text : undefined };
    } catch (err) {
      return {
        success: false,
        output: null,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  // --- Federation ---

  async addPeer(
    instanceId: string,
    peerId: string,
    peerUrl: string,
  ): Promise<void> {
    const result = await this.callTool(instanceId, "gateway_add_peer", {
      key: peerId,
      url: peerUrl,
    });
    if (!result.success) {
      throw new Error(`Failed to add peer: ${result.error}`);
    }
  }

  async removePeer(instanceId: string, peerId: string): Promise<void> {
    const result = await this.callTool(instanceId, "gateway_remove_peer", {
      key: peerId,
    });
    if (!result.success) {
      throw new Error(`Failed to remove peer: ${result.error}`);
    }
  }

  async listPeers(instanceId: string): Promise<Peer[]> {
    const result = await this.callTool(instanceId, "gateway_list_peers", {});
    if (!result.success) {
      throw new Error(`Failed to list peers: ${result.error}`);
    }
    const data = result.output as Array<Record<string, unknown>>;
    return (data ?? []).map((p) => ({
      id: String(p.key ?? p.id ?? ""),
      name: p.name ? String(p.name) : undefined,
      url: String(p.url ?? ""),
      status: (p.status as Peer["status"]) ?? "unknown",
      toolCount: typeof p.toolCount === "number" ? p.toolCount : undefined,
    }));
  }

  // --- Discovery ---

  async discover(
    instanceId: string,
    scope?: string,
  ): Promise<DiscoveredNode[]> {
    // First trigger discovery
    const discoverResult = await this.callTool(instanceId, "iot_discover", {
      connection: scope ?? "",
    });
    if (!discoverResult.success) {
      throw new Error(`Discovery failed: ${discoverResult.error}`);
    }

    // Then browse the tree
    const browseResult = await this.callTool(instanceId, "iot_browse", {
      connection: scope ?? "",
      path: "",
    });

    if (!browseResult.success) {
      return [];
    }

    const nodes = browseResult.output as Array<Record<string, unknown>>;
    return (nodes ?? []).map((n) => this.mapNode(n));
  }

  private mapNode(raw: Record<string, unknown>): DiscoveredNode {
    return {
      path: String(raw.path ?? raw.name ?? ""),
      type: String(raw.type ?? "unknown"),
      name: raw.name ? String(raw.name) : undefined,
      children: Array.isArray(raw.children)
        ? (raw.children as Record<string, unknown>[]).map((c) => this.mapNode(c))
        : undefined,
      metadata: raw.metadata as Record<string, unknown> | undefined,
    };
  }

  async shutdown(): Promise<void> {
    const ids = Array.from(this.connections.keys());
    await Promise.all(
      ids.map((id) => this.disconnect(id).catch(() => {})),
    );
  }

  private getConnection(instanceId: string): GatewayConnection {
    const conn = this.connections.get(instanceId);
    if (!conn) {
      throw new Error(
        `Instance "${instanceId}" not found. Available: ${Array.from(this.connections.keys()).join(", ") || "(none)"}`,
      );
    }
    return conn;
  }
}
