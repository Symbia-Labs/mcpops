/**
 * mcpops status — Unified status across all instances
 */

import type { Command } from "commander";
import { loadConfig } from "../config.js";
import { ProviderRegistry } from "../provider-registry.js";
import { fmt } from "../output.js";
import type { InstanceStatus } from "../provider.js";

export function registerStatusCommand(
  program: Command,
  registry: ProviderRegistry,
): void {
  program
    .command("status")
    .description("Show status of all configured instances")
    .argument("[instance]", "Show status for a specific instance")
    .option("--json", "Output as JSON")
    .action(async (instance: string | undefined, opts: { json?: boolean }) => {
      const config = loadConfig();
      const entries = Object.entries(config.instances);

      if (entries.length === 0) {
        console.log(fmt.dim("No instances configured. Run: mcpops provider add <provider> <name> <url>"));
        return;
      }

      // Filter to single instance if specified
      const targets = instance
        ? entries.filter(([name]) => name === instance)
        : entries;

      if (instance && targets.length === 0) {
        console.error(fmt.err(`Instance "${instance}" not found`));
        process.exitCode = 1;
        return;
      }

      // Connect to all targets and gather status
      const statuses: InstanceStatus[] = [];

      for (const [name, entry] of targets) {
        const provider = registry.getProvider(entry.provider);

        try {
          await provider.connect({
            name,
            provider: entry.provider,
            url: entry.url,
            auth: entry.auth,
          });
          const st = await provider.status(name);
          statuses.push(st);
        } catch (err) {
          statuses.push({
            name,
            provider: entry.provider,
            url: entry.url,
            state: "error",
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }

      if (opts.json) {
        console.log(JSON.stringify(statuses, null, 2));
        await registry.shutdownAll();
        return;
      }

      // Formatted output
      console.log();
      console.log(fmt.header("mcpops status"));
      console.log();

      const rows = statuses.map((s) => [
        fmt.bold(s.name),
        fmt.dim(s.provider),
        fmt.status(s.state),
        s.toolCount != null ? `${s.toolCount} tools` : fmt.dim("—"),
        s.peerCount != null ? `${s.peerCount} peers` : fmt.dim("—"),
        s.error ? fmt.err(s.error.slice(0, 50)) : "",
      ]);

      console.log(
        fmt.table(rows, ["INSTANCE", "PROVIDER", "STATUS", "TOOLS", "PEERS", "ERROR"]),
      );

      // Federation summary
      if (config.federations.length > 0) {
        console.log();
        console.log(fmt.header("Federations"));
        console.log();
        const fedRows = config.federations.map((f) => [
          fmt.bold(f.from),
          "→",
          fmt.bold(f.to),
          fmt.dim(f.mode),
        ]);
        console.log(fmt.table(fedRows, ["FROM", "", "TO", "MODE"]));
      }

      console.log();
      await registry.shutdownAll();
    });
}
