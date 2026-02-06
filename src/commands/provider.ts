/**
 * mcpops provider — Manage provider instances
 */

import type { Command } from "commander";
import { loadConfig, saveConfig, addInstance, removeInstance } from "../config.js";
import { ProviderRegistry } from "../provider-registry.js";
import { fmt } from "../output.js";

export function registerProviderCommand(
  program: Command,
  registry: ProviderRegistry,
): void {
  const cmd = program
    .command("provider")
    .description("Manage MCP gateway provider instances");

  // mcpops provider list
  cmd
    .command("list")
    .description("List available providers and configured instances")
    .action(() => {
      const config = loadConfig();
      const available = registry.listAvailable();

      console.log();
      console.log(fmt.header("Available Providers"));
      console.log();
      for (const name of available) {
        const provider = registry.getProvider(name);
        console.log(
          `  ${fmt.bold(name)}  v${provider.version}  ` +
            fmt.dim(
              [
                provider.capabilities.canFederate && "federation",
                provider.capabilities.canBridge && "bridging",
                provider.capabilities.canDiscover && "discovery",
                provider.capabilities.supportsAuth && "auth",
                provider.capabilities.supportsNamespaces && "namespaces",
              ]
                .filter(Boolean)
                .join(", "),
            ),
        );
      }

      const entries = Object.entries(config.instances);
      if (entries.length > 0) {
        console.log();
        console.log(fmt.header("Configured Instances"));
        console.log();
        const rows = entries.map(([name, entry]) => [
          fmt.bold(name),
          fmt.dim(entry.provider),
          entry.url,
          entry.auth?.type ?? fmt.dim("none"),
        ]);
        console.log(fmt.table(rows, ["NAME", "PROVIDER", "URL", "AUTH"]));
      } else {
        console.log();
        console.log(fmt.dim("No instances configured."));
      }
      console.log();
    });

  // mcpops provider add <provider> <name> <url>
  cmd
    .command("add")
    .description("Add a gateway instance")
    .argument("<provider>", "Provider type (e.g., iot-gateway, metamcp)")
    .argument("<name>", "Instance name")
    .argument("<url>", "Gateway URL")
    .option("--auth-type <type>", "Auth type (api-key, bearer, basic, none)")
    .option("--auth-key <key>", "API key or bearer token")
    .action(
      async (
        providerName: string,
        name: string,
        url: string,
        opts: { authType?: string; authKey?: string },
      ) => {
        // Validate provider exists
        try {
          registry.getProvider(providerName);
        } catch {
          console.error(
            fmt.err(`Unknown provider "${providerName}". Available: ${registry.listAvailable().join(", ")}`),
          );
          process.exitCode = 1;
          return;
        }

        // Validate URL
        try {
          new URL(url);
        } catch {
          console.error(fmt.err(`Invalid URL: ${url}`));
          process.exitCode = 1;
          return;
        }

        const config = loadConfig();

        try {
          const updated = addInstance(config, name, {
            provider: providerName,
            url,
            auth:
              opts.authType && opts.authType !== "none"
                ? { type: opts.authType as "api-key", key: opts.authKey }
                : undefined,
          });
          saveConfig(updated);
          console.log(fmt.ok(`✓ Added instance "${name}" (${providerName}) → ${url}`));
        } catch (err) {
          console.error(fmt.err(err instanceof Error ? err.message : String(err)));
          process.exitCode = 1;
        }
      },
    );

  // mcpops provider remove <name>
  cmd
    .command("remove")
    .description("Remove a gateway instance")
    .argument("<name>", "Instance name to remove")
    .action((name: string) => {
      const config = loadConfig();
      try {
        const updated = removeInstance(config, name);
        saveConfig(updated);
        console.log(fmt.ok(`✓ Removed instance "${name}"`));
      } catch (err) {
        console.error(fmt.err(err instanceof Error ? err.message : String(err)));
        process.exitCode = 1;
      }
    });
}
