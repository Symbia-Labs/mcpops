#!/usr/bin/env node

/**
 * mcpops — Universal MCP Operations CLI
 *
 * Manage any MCP gateway from one control plane.
 */

import { Command } from "commander";
import { ProviderRegistry } from "./provider-registry.js";
import { registerStatusCommand } from "./commands/status.js";
import { registerProviderCommand } from "./commands/provider.js";
import { registerToolsCommand } from "./commands/tools.js";
import { registerConnectCommand } from "./commands/connect.js";
import { registerDiscoverCommand } from "./commands/discover.js";
import { registerConfigCommand } from "./commands/config.js";

const program = new Command();
const registry = new ProviderRegistry();

program
  .name("mcpops")
  .version("0.1.0")
  .description(
    "Universal MCP operations CLI — manage any MCP gateway from one control plane",
  );

// Register all commands
registerStatusCommand(program, registry);
registerProviderCommand(program, registry);
registerToolsCommand(program, registry);
registerConnectCommand(program, registry);
registerDiscoverCommand(program, registry);
registerConfigCommand(program);

// Error handling
program.exitOverride();

try {
  await program.parseAsync(process.argv);
} catch (err) {
  if (
    err instanceof Error &&
    "code" in err &&
    (err as { code: string }).code === "commander.helpDisplayed"
  ) {
    // Help was displayed, exit cleanly
  } else if (
    err instanceof Error &&
    "code" in err &&
    (err as { code: string }).code === "commander.version"
  ) {
    // Version was displayed
  } else {
    // Unexpected error
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
  }
} finally {
  await registry.shutdownAll();
}
