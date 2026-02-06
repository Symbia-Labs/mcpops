/**
 * mcpops — Universal MCP Operations CLI
 *
 * Public API exports for programmatic usage.
 */

export { Provider } from "./provider.js";
export type {
  ProviderCapabilities,
  InstanceConfig,
  InstanceStatus,
  Instance,
  AuthConfig,
  Tool,
  ToolResult,
  HealthResult,
  Peer,
  DiscoveredNode,
} from "./provider.js";

export { ProviderRegistry } from "./provider-registry.js";

export { loadConfig, saveConfig, validateConfig } from "./config.js";
export type { Config, InstanceEntry, FederationEntry } from "./config.js";

export { IoTGatewayProvider } from "./providers/iot-gateway/index.js";
export { MetaMCPProvider } from "./providers/metamcp/index.js";
