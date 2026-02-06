/**
 * mcpops connect/disconnect — Federate instances
 */

import type { Command } from "commander";
import {
  loadConfig,
  saveConfig,
  addFederation,
  removeFederation,
} from "../config.js";
import { ProviderRegistry } from "../provider-registry.js";
import { fmt } from "../output.js";

export function registerConnectCommand(
  program: Command,
  registry: ProviderRegistry,
): void {
  // mcpops connect <from> <to>
  program
    .command("connect")
    .description("Federate two instances (create a peer or bridge link)")
    .argument("<from>", "Source instance name")
    .argument("<to>", "Target instance name")
    .option("-m, --mode <mode>", "Connection mode: peer or bridge", "peer")
    .option("--live", "Also establish the connection immediately (not just config)")
    .action(
      async (
        from: string,
        to: string,
        opts: { mode: string; live?: boolean },
      ) => {
        const mode = opts.mode as "peer" | "bridge";
        if (mode !== "peer" && mode !== "bridge") {
          console.error(fmt.err('Mode must be "peer" or "bridge"'));
          process.exitCode = 1;
          return;
        }

        const config = loadConfig();

        // Save to config
        try {
          const updated = addFederation(config, from, to, mode);
          saveConfig(updated);
          console.log(
            fmt.ok(`✓ Federation: ${from} → ${to} (${mode})`),
          );
        } catch (err) {
          console.error(fmt.err(err instanceof Error ? err.message : String(err)));
          process.exitCode = 1;
          return;
        }

        // Optionally establish live connection
        if (opts.live) {
          const fromEntry = config.instances[from];
          const toEntry = config.instances[to];

          const fromProvider = registry.getProvider(fromEntry.provider);
          if (!fromProvider.addPeer) {
            console.log(
              fmt.warn(`⚠ Provider "${fromEntry.provider}" does not support live federation`),
            );
            return;
          }

          try {
            await fromProvider.connect({
              name: from,
              provider: fromEntry.provider,
              url: fromEntry.url,
              auth: fromEntry.auth,
            });
            await fromProvider.addPeer(from, to, toEntry.url);
            console.log(fmt.ok(`✓ Live connection established`));
          } catch (err) {
            console.error(
              fmt.warn(
                `⚠ Config saved but live connection failed: ${err instanceof Error ? err.message : String(err)}`,
              ),
            );
          }

          await registry.shutdownAll();
        }
      },
    );

  // mcpops disconnect <from> <to>
  program
    .command("disconnect")
    .description("Remove federation between two instances")
    .argument("<from>", "Source instance name")
    .argument("<to>", "Target instance name")
    .option("--live", "Also tear down the live connection")
    .action(async (from: string, to: string, opts: { live?: boolean }) => {
      const config = loadConfig();

      try {
        const updated = removeFederation(config, from, to);
        saveConfig(updated);
        console.log(fmt.ok(`✓ Removed federation: ${from} → ${to}`));
      } catch (err) {
        console.error(fmt.err(err instanceof Error ? err.message : String(err)));
        process.exitCode = 1;
        return;
      }

      if (opts.live) {
        const fromEntry = config.instances[from];
        const fromProvider = registry.getProvider(fromEntry.provider);

        if (fromProvider.removePeer) {
          try {
            await fromProvider.connect({
              name: from,
              provider: fromEntry.provider,
              url: fromEntry.url,
              auth: fromEntry.auth,
            });
            await fromProvider.removePeer(from, to);
            console.log(fmt.ok(`✓ Live connection torn down`));
          } catch (err) {
            console.error(
              fmt.warn(
                `⚠ Config updated but live disconnect failed: ${err instanceof Error ? err.message : String(err)}`,
              ),
            );
          }
          await registry.shutdownAll();
        }
      }
    });
}
