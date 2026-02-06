/**
 * mcpops Configuration
 *
 * Loads and validates ~/.config/mcpops/config.yaml
 */

import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import { z } from "zod";
import { parse as parseYaml, stringify as stringifyYaml } from "yaml";

// --- Zod schemas ---

const AuthSchema = z.object({
  type: z.enum(["api-key", "bearer", "basic", "none"]).default("none"),
  key: z.string().optional(),
  username: z.string().optional(),
  password: z.string().optional(),
});

const InstanceSchema = z.object({
  provider: z.string().min(1),
  url: z.string().url(),
  auth: AuthSchema.optional(),
  metadata: z.record(z.unknown()).optional(),
});

const FederationSchema = z.object({
  from: z.string().min(1),
  to: z.string().min(1),
  mode: z.enum(["peer", "bridge"]).default("peer"),
});

const ConfigSchema = z.object({
  version: z.number().default(1),
  instances: z.record(InstanceSchema).default({}),
  federations: z.array(FederationSchema).default([]),
});

export type Config = z.infer<typeof ConfigSchema>;
export type InstanceEntry = z.infer<typeof InstanceSchema>;
export type FederationEntry = z.infer<typeof FederationSchema>;

// --- Config paths ---

function getConfigDir(): string {
  return process.env.MCPOPS_CONFIG_DIR ?? join(homedir(), ".config", "mcpops");
}

function getConfigPath(): string {
  return process.env.MCPOPS_CONFIG ?? join(getConfigDir(), "config.yaml");
}

// --- Config operations ---

export function loadConfig(): Config {
  const configPath = getConfigPath();

  if (!existsSync(configPath)) {
    return { version: 1, instances: {}, federations: [] };
  }

  const raw = readFileSync(configPath, "utf-8");
  const parsed = parseYaml(raw);
  return ConfigSchema.parse(parsed);
}

export function saveConfig(config: Config): void {
  const configDir = getConfigDir();
  const configPath = getConfigPath();

  if (!existsSync(configDir)) {
    mkdirSync(configDir, { recursive: true });
  }

  const yaml = stringifyYaml(config, { indent: 2 });
  writeFileSync(configPath, yaml, "utf-8");
}

export function validateConfig(config: unknown): {
  valid: boolean;
  errors?: string[];
} {
  const result = ConfigSchema.safeParse(config);
  if (result.success) {
    return { valid: true };
  }
  return {
    valid: false,
    errors: result.error.issues.map(
      (i) => `${i.path.join(".")}: ${i.message}`,
    ),
  };
}

export function addInstance(
  config: Config,
  name: string,
  entry: InstanceEntry,
): Config {
  if (config.instances[name]) {
    throw new Error(`Instance "${name}" already exists`);
  }
  return {
    ...config,
    instances: { ...config.instances, [name]: entry },
  };
}

export function removeInstance(config: Config, name: string): Config {
  if (!config.instances[name]) {
    throw new Error(`Instance "${name}" not found`);
  }
  const { [name]: _, ...rest } = config.instances;
  return {
    ...config,
    instances: rest,
    federations: config.federations.filter(
      (f) => f.from !== name && f.to !== name,
    ),
  };
}

export function addFederation(
  config: Config,
  from: string,
  to: string,
  mode: "peer" | "bridge" = "peer",
): Config {
  if (!config.instances[from]) {
    throw new Error(`Instance "${from}" not found`);
  }
  if (!config.instances[to]) {
    throw new Error(`Instance "${to}" not found`);
  }
  const exists = config.federations.some(
    (f) => f.from === from && f.to === to,
  );
  if (exists) {
    throw new Error(`Federation from "${from}" to "${to}" already exists`);
  }
  return {
    ...config,
    federations: [...config.federations, { from, to, mode }],
  };
}

export function removeFederation(
  config: Config,
  from: string,
  to: string,
): Config {
  const before = config.federations.length;
  const federations = config.federations.filter(
    (f) => !(f.from === from && f.to === to),
  );
  if (federations.length === before) {
    throw new Error(`No federation from "${from}" to "${to}" found`);
  }
  return { ...config, federations };
}

export function getConfigPath_public(): string {
  return getConfigPath();
}
