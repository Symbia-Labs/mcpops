/**
 * mcpops Provider: MetaMCP
 *
 * Manages MetaMCP instances via REST API + MCP protocol.
 * Supports server/namespace management and aggregated tool discovery.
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
} from "../../provider.js";

interface MetaMCPConnection {
  config: InstanceConfig;
  client: Client | null;
  transport: StreamableHTTPClientTransport | null;
  state: InstanceState;
  error?: string;
}

export class MetaMCPProvider extends Provider {
  readonly name = "metamcp";
  readonly version = "0.1.0";
  readonly capabilities: ProviderCapabilities = {
    canFederate: false,
    canBridge: false,
    canDiscover: false,
    supportsAuth: true,
    supportsNamespaces: true,
  };

  private connections = new Map<string, MetaMCPConnection>();

  async connect(config: InstanceConfig): Promise<void> {
    if (this.connections.has(config.name)) {
      throw new Error(`Instance "${config.name}" already connected`);
    }

    const conn: MetaMCPConnection = {
      config,
      client: null,
      transport: null,
      state: "disconnected",
    };

    // Try MCP connection to the default endpoint
    try {
      const mcpUrl = this.getMcpUrl(config.url);
      const headers = this.getAuthHeaders(config);

      const transport = new StreamableHTTPClientTransport(new URL(mcpUrl), {
        requestInit: { headers },
      });

      const client = new Client(
        { name: `mcpops-metamcp-${config.name}`, version: "0.1.0" },
        { capabilities: {} },
      );

      await client.connect(transport);
      conn.client = client;
      conn.transport = transport;
      conn.state = "connected";
    } catch (err) {
      // MCP connection optional — REST API still available
      conn.state = "connected";
      conn.error = `MCP: ${err instanceof Error ? err.message : String(err)} (REST API may still work)`;
    }

    this.connections.set(config.name, conn);
  }

  async disconnect(instanceId: string): Promise<void> {
    const conn = this.getConnection(instanceId);
    try {
      if (conn.client) await conn.client.close();
    } catch {
      // swallow
    }
    conn.state = "disconnected";
    this.connections.delete(instanceId);
  }

  async healthCheck(instanceId: string): Promise<HealthResult> {
    const conn = this.getConnection(instanceId);
    const start = performance.now();

    try {
      const res = await this.apiRequest(conn, "/health");
      const latencyMs = Math.round(performance.now() - start);

      return {
        healthy: res.ok,
        latencyMs,
        details: res.ok ? ((await res.json()) as Record<string, unknown>) : { status: res.status },
      };
    } catch (err) {
      return {
        healthy: false,
        latencyMs: Math.round(performance.now() - start),
        details: { error: err instanceof Error ? err.message : String(err) },
      };
    }
  }

  async status(instanceId: string): Promise<InstanceStatus> {
    const conn = this.getConnection(instanceId);
    const health = await this.healthCheck(instanceId);

    let toolCount: number | undefined;

    if (conn.client) {
      try {
        const tools = await conn.client.listTools();
        toolCount = tools.tools.length;
      } catch {
        // tool listing failed
      }
    }

    // Try to get server count from REST API as peer count proxy
    let peerCount: number | undefined;
    try {
      const peers = await this.listPeers(instanceId);
      peerCount = peers.length;
    } catch {
      // REST API not available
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

    // Prefer MCP protocol for tool listing
    if (conn.client) {
      const result = await conn.client.listTools();
      return result.tools.map((t) => ({
        name: t.name,
        description: t.description ?? "",
        inputSchema: t.inputSchema as Record<string, unknown> | undefined,
      }));
    }

    // Fallback: REST API
    try {
      const res = await this.apiRequest(conn, "/api/tools");
      if (res.ok) {
        const data = (await res.json()) as Array<Record<string, unknown>>;
        return data.map((t) => ({
          name: String(t.name ?? ""),
          description: String(t.description ?? ""),
          inputSchema: t.inputSchema as Record<string, unknown> | undefined,
        }));
      }
    } catch {
      // REST fallback failed
    }

    throw new Error(`Cannot list tools for "${instanceId}" — no MCP or REST connection`);
  }

  async callTool(
    instanceId: string,
    tool: string,
    args: Record<string, unknown>,
  ): Promise<ToolResult> {
    const conn = this.getConnection(instanceId);

    if (!conn.client) {
      return {
        success: false,
        output: null,
        error: `No MCP connection to "${instanceId}" — tool calls require MCP transport`,
      };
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

  // --- MetaMCP "peers" are its managed MCP servers ---

  async listPeers(instanceId: string): Promise<Peer[]> {
    const conn = this.getConnection(instanceId);

    // MetaMCP manages servers — list them as "peers"
    try {
      const res = await this.apiRequest(conn, "/api/servers");
      if (res.ok) {
        const data = (await res.json()) as Array<Record<string, unknown>>;
        return data.map((s) => ({
          id: String(s.id ?? s.name ?? ""),
          name: s.name ? String(s.name) : undefined,
          url: String(s.url ?? s.command ?? ""),
          status: s.active ? "connected" as const : "disconnected" as const,
          toolCount: typeof s.toolCount === "number" ? s.toolCount : undefined,
        }));
      }
    } catch {
      // REST API not available
    }

    return [];
  }

  async shutdown(): Promise<void> {
    const ids = Array.from(this.connections.keys());
    await Promise.all(
      ids.map((id) => this.disconnect(id).catch(() => {})),
    );
  }

  // --- Internal helpers ---

  private getMcpUrl(baseUrl: string): string {
    // MetaMCP default MCP endpoint: /metamcp/default/mcp
    const url = new URL(baseUrl);
    if (url.pathname === "/" || url.pathname === "") {
      url.pathname = "/metamcp/default/mcp";
    }
    return url.toString();
  }

  private getAuthHeaders(config: InstanceConfig): Record<string, string> {
    const headers: Record<string, string> = {};
    if (config.auth?.type === "api-key" && config.auth.key) {
      headers["Authorization"] = `Bearer ${config.auth.key}`;
    }
    return headers;
  }

  private async apiRequest(conn: MetaMCPConnection, path: string): Promise<Response> {
    const url = new URL(path, conn.config.url);
    const headers = this.getAuthHeaders(conn.config);
    return fetch(url.toString(), {
      headers,
      signal: AbortSignal.timeout(5000),
    });
  }

  private getConnection(instanceId: string): MetaMCPConnection {
    const conn = this.connections.get(instanceId);
    if (!conn) {
      throw new Error(
        `Instance "${instanceId}" not found. Available: ${Array.from(this.connections.keys()).join(", ") || "(none)"}`,
      );
    }
    return conn;
  }
}
