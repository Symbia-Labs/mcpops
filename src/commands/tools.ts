/**
 * mcpops tools — List and call tools across instances
 */

import type { Command } from "commander";
import { loadConfig } from "../config.js";
import { ProviderRegistry } from "../provider-registry.js";
import { fmt } from "../output.js";

export function registerToolsCommand(
  program: Command,
  registry: ProviderRegistry,
): void {
  const cmd = program
    .command("tools")
    .description("Discover and call tools across MCP instances");

  // mcpops tools list
  cmd
    .command("list")
    .description("List tools from all or specific instances")
    .option("-i, --instance <name>", "Filter to a specific instance")
    .option("--json", "Output as JSON")
    .action(async (opts: { instance?: string; json?: boolean }) => {
      const config = loadConfig();
      const entries = Object.entries(config.instances);

      const targets = opts.instance
        ? entries.filter(([name]) => name === opts.instance)
        : entries;

      if (opts.instance && targets.length === 0) {
        console.error(fmt.err(`Instance "${opts.instance}" not found`));
        process.exitCode = 1;
        return;
      }

      const allTools: Array<{
        instance: string;
        provider: string;
        name: string;
        description: string;
      }> = [];

      for (const [name, entry] of targets) {
        const provider = registry.getProvider(entry.provider);

        try {
          await provider.connect({
            name,
            provider: entry.provider,
            url: entry.url,
            auth: entry.auth,
          });
          const tools = await provider.listTools(name);
          for (const tool of tools) {
            allTools.push({
              instance: name,
              provider: entry.provider,
              name: tool.name,
              description: tool.description,
            });
          }
        } catch (err) {
          if (!opts.json) {
            console.error(
              fmt.warn(`⚠ ${name}: ${err instanceof Error ? err.message : String(err)}`),
            );
          }
        }
      }

      if (opts.json) {
        console.log(JSON.stringify(allTools, null, 2));
        await registry.shutdownAll();
        return;
      }

      if (allTools.length === 0) {
        console.log(fmt.dim("No tools found."));
        await registry.shutdownAll();
        return;
      }

      console.log();
      console.log(fmt.header(`Tools (${allTools.length})`));
      console.log();

      const rows = allTools.map((t) => [
        fmt.bold(t.instance),
        t.name,
        fmt.dim(t.description.slice(0, 60) || "—"),
      ]);

      console.log(fmt.table(rows, ["INSTANCE", "TOOL", "DESCRIPTION"]));
      console.log();

      await registry.shutdownAll();
    });

  // mcpops tools call <instance> <tool> [args]
  cmd
    .command("call")
    .description("Call a tool on an instance")
    .argument("<instance>", "Instance name")
    .argument("<tool>", "Tool name")
    .argument("[args]", 'Tool arguments as JSON (e.g., \'{"key":"value"}\')')
    .option("--json", "Output as JSON")
    .action(
      async (
        instanceName: string,
        tool: string,
        argsStr: string | undefined,
        opts: { json?: boolean },
      ) => {
        const config = loadConfig();
        const entry = config.instances[instanceName];

        if (!entry) {
          console.error(fmt.err(`Instance "${instanceName}" not found`));
          process.exitCode = 1;
          return;
        }

        let args: Record<string, unknown> = {};
        if (argsStr) {
          try {
            args = JSON.parse(argsStr) as Record<string, unknown>;
          } catch {
            console.error(fmt.err("Invalid JSON arguments"));
            process.exitCode = 1;
            return;
          }
        }

        const provider = registry.getProvider(entry.provider);

        try {
          await provider.connect({
            name: instanceName,
            provider: entry.provider,
            url: entry.url,
            auth: entry.auth,
          });

          const result = await provider.callTool(instanceName, tool, args);

          if (opts.json) {
            console.log(JSON.stringify(result, null, 2));
          } else if (result.success) {
            console.log(
              typeof result.output === "string"
                ? result.output
                : JSON.stringify(result.output, null, 2),
            );
          } else {
            console.error(fmt.err(`Tool call failed: ${result.error}`));
            process.exitCode = 1;
          }
        } catch (err) {
          console.error(fmt.err(err instanceof Error ? err.message : String(err)));
          process.exitCode = 1;
        }

        await registry.shutdownAll();
      },
    );
}
