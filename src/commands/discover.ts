/**
 * mcpops discover — Device/service discovery on instances
 */

import type { Command } from "commander";
import { loadConfig } from "../config.js";
import { ProviderRegistry } from "../provider-registry.js";
import { fmt } from "../output.js";
import type { DiscoveredNode } from "../provider.js";

export function registerDiscoverCommand(
  program: Command,
  registry: ProviderRegistry,
): void {
  program
    .command("discover")
    .description("Discover devices, services, or data paths on an instance")
    .argument("<instance>", "Instance name")
    .argument("[scope]", "Discovery scope (e.g., connection name or path prefix)")
    .option("--json", "Output as JSON")
    .option("-d, --depth <n>", "Max display depth", "3")
    .action(
      async (
        instanceName: string,
        scope: string | undefined,
        opts: { json?: boolean; depth: string },
      ) => {
        const config = loadConfig();
        const entry = config.instances[instanceName];

        if (!entry) {
          console.error(fmt.err(`Instance "${instanceName}" not found`));
          process.exitCode = 1;
          return;
        }

        const provider = registry.getProvider(entry.provider);

        if (!provider.discover) {
          console.error(
            fmt.err(`Provider "${entry.provider}" does not support discovery`),
          );
          process.exitCode = 1;
          return;
        }

        try {
          await provider.connect({
            name: instanceName,
            provider: entry.provider,
            url: entry.url,
            auth: entry.auth,
          });

          console.log(
            fmt.dim(`Discovering on ${instanceName}${scope ? ` (scope: ${scope})` : ""}...`),
          );

          const nodes = await provider.discover(instanceName, scope);

          if (opts.json) {
            console.log(JSON.stringify(nodes, null, 2));
          } else if (nodes.length === 0) {
            console.log(fmt.dim("No nodes discovered."));
          } else {
            console.log();
            console.log(fmt.header(`Discovered (${countNodes(nodes)} nodes)`));
            console.log();
            const maxDepth = parseInt(opts.depth, 10) || 3;
            for (const node of nodes) {
              printTree(node, "", true, 0, maxDepth);
            }
            console.log();
          }
        } catch (err) {
          console.error(fmt.err(err instanceof Error ? err.message : String(err)));
          process.exitCode = 1;
        }

        await registry.shutdownAll();
      },
    );
}

function printTree(
  node: DiscoveredNode,
  prefix: string,
  isLast: boolean,
  depth: number,
  maxDepth: number,
): void {
  if (depth >= maxDepth) return;

  const connector = isLast ? "└── " : "├── ";
  const typeTag = fmt.dim(`[${node.type}]`);
  const name = node.name ?? node.path;
  console.log(`${prefix}${connector}${fmt.bold(name)} ${typeTag}`);

  if (node.children) {
    const newPrefix = prefix + (isLast ? "    " : "│   ");
    node.children.forEach((child, i) => {
      const childIsLast = i === node.children!.length - 1;
      printTree(child, newPrefix, childIsLast, depth + 1, maxDepth);
    });
  }
}

function countNodes(nodes: DiscoveredNode[]): number {
  let count = nodes.length;
  for (const node of nodes) {
    if (node.children) count += countNodes(node.children);
  }
  return count;
}
