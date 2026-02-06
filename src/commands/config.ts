/**
 * mcpops config — Configuration management
 */

import type { Command } from "commander";
import { loadConfig, validateConfig, getConfigPath_public } from "../config.js";
import { fmt } from "../output.js";
import { stringify as stringifyYaml } from "yaml";

export function registerConfigCommand(program: Command): void {
  const cmd = program
    .command("config")
    .description("View and manage mcpops configuration");

  // mcpops config show
  cmd
    .command("show")
    .description("Display current configuration")
    .option("--json", "Output as JSON instead of YAML")
    .action((opts: { json?: boolean }) => {
      const config = loadConfig();

      console.log();
      console.log(fmt.header("Configuration"));
      console.log(fmt.dim(getConfigPath_public()));
      console.log();

      if (opts.json) {
        console.log(JSON.stringify(config, null, 2));
      } else {
        console.log(stringifyYaml(config, { indent: 2 }));
      }
    });

  // mcpops config export
  cmd
    .command("export")
    .description("Export configuration as YAML to stdout")
    .action(() => {
      const config = loadConfig();
      process.stdout.write(stringifyYaml(config, { indent: 2 }));
    });

  // mcpops config validate
  cmd
    .command("validate")
    .description("Validate configuration file")
    .action(() => {
      try {
        const config = loadConfig();
        const result = validateConfig(config);

        if (result.valid) {
          const instanceCount = Object.keys(config.instances).length;
          const fedCount = config.federations.length;
          console.log(
            fmt.ok(
              `✓ Config valid: ${instanceCount} instance(s), ${fedCount} federation(s)`,
            ),
          );
        } else {
          console.error(fmt.err("✖ Config validation errors:"));
          for (const error of result.errors ?? []) {
            console.error(fmt.err(`  - ${error}`));
          }
          process.exitCode = 1;
        }
      } catch (err) {
        console.error(fmt.err(`✖ Failed to load config: ${err instanceof Error ? err.message : String(err)}`));
        process.exitCode = 1;
      }
    });

  // mcpops config path
  cmd
    .command("path")
    .description("Print the config file path")
    .action(() => {
      console.log(getConfigPath_public());
    });
}
