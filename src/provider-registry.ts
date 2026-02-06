/**
 * mcpops Provider Registry
 *
 * Discovers and loads provider implementations.
 * Built-in providers are loaded directly.
 * External providers can be loaded via dynamic import from node_modules.
 */

import { Provider } from "./provider.js";
import { IoTGatewayProvider } from "./providers/iot-gateway/index.js";
import { MetaMCPProvider } from "./providers/metamcp/index.js";

const builtinProviders: Record<string, () => Provider> = {
  "iot-gateway": () => new IoTGatewayProvider(),
  metamcp: () => new MetaMCPProvider(),
};

export class ProviderRegistry {
  private providers = new Map<string, Provider>();

  /** Get or create a provider by name */
  getProvider(name: string): Provider {
    const existing = this.providers.get(name);
    if (existing) return existing;

    const factory = builtinProviders[name];
    if (!factory) {
      throw new Error(
        `Unknown provider "${name}". Available: ${this.listAvailable().join(", ")}`,
      );
    }

    const provider = factory();
    this.providers.set(name, provider);
    return provider;
  }

  /** List all available provider names */
  listAvailable(): string[] {
    return Object.keys(builtinProviders);
  }

  /** List all instantiated providers */
  listActive(): Array<{ name: string; provider: Provider }> {
    return Array.from(this.providers.entries()).map(([name, provider]) => ({
      name,
      provider,
    }));
  }

  /** Shut down all active providers */
  async shutdownAll(): Promise<void> {
    const shutdowns = Array.from(this.providers.values()).map((p) =>
      p.shutdown().catch(() => {}),
    );
    await Promise.all(shutdowns);
    this.providers.clear();
  }
}
