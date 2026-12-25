/**
 * @packageDocumentation
 *
 * Config loading and singleton management.
 * Loads config from a JSON file, validates with Zod, applies env var substitution,
 * resolves runtime types via resolve.ts, and exposes getConfig()/resetConfig()
 * and onConfigReload().
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  deprecatedSettingWarning,
  readConfigSettings,
} from './deprecatedSettings.js';
import { migrateConfigPath } from './migration.js';
import { buildRuntimeConfig } from './resolve.js';
import { jeevesConfigSchema } from './schema.js';
import type { RuntimeConfig } from './types.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../../..');

/**
 * Load and validate jeeves-server configuration from a JSON file.
 *
 * @param configPath - Optional explicit path to a config file.
 * @returns Resolved runtime configuration.
 */
export function loadConfig(configPath?: string): RuntimeConfig {
  const resolvedPath = configPath
    ? migrateConfigPath(configPath)
    : findDefaultConfig();

  if (!fs.existsSync(resolvedPath)) {
    throw new Error(
      `Configuration file not found: ${resolvedPath}\n` +
        `Create a jeeves-server config.json file or pass --config <path>.`,
    );
  }

  // Reject non-JSON config files
  const ext = path.extname(resolvedPath).toLowerCase();
  if (ext && ext !== '.json') {
    throw new Error(
      `Unsupported config file format: ${ext}\n` +
        `Only JSON configuration files are supported. ` +
        `Please convert your config to JSON format.`,
    );
  }

  const rawContent = fs.readFileSync(resolvedPath, 'utf8');
  let rawConfig: Record<string, unknown>;
  try {
    rawConfig = JSON.parse(rawContent) as Record<string, unknown>;
  } catch (err) {
    throw new Error(
      `Failed to parse config file ${resolvedPath}: ${err instanceof Error ? err.message : String(err)}`,
      { cause: err },
    );
  }

  // Strip deprecated properties (each warned with its reason) and
  // substitute ${VAR}s, as `config validate` and config apply do (#294).
  const { prepared, deprecated } = readConfigSettings(rawConfig);
  for (const setting of deprecated)
    console.warn(
      `[jeeves-server] ${deprecatedSettingWarning(setting, resolvedPath)}`,
    );

  const parseResult = jeevesConfigSchema.safeParse(prepared);
  if (!parseResult.success) {
    const issues = parseResult.error.issues
      .map((i) => `  - ${i.path.join('.')}: ${i.message}`)
      .join('\n');
    throw new Error(`Invalid configuration in ${resolvedPath}:\n${issues}`);
  }

  return {
    ...buildRuntimeConfig(parseResult.data, rootDir, resolvedPath),
    ...(deprecated.length > 0 ? { deprecatedSettings: deprecated } : {}),
  };
}

/**
 * Find the default config file in the package root directory.
 */
function findDefaultConfig(): string {
  // Try new convention first
  const newPath = path.join(rootDir, 'jeeves-server', 'config.json');
  if (fs.existsSync(newPath)) return newPath;

  // Fall back to old convention
  const oldPath = path.join(rootDir, 'jeeves-server.config.json');
  if (fs.existsSync(oldPath)) return oldPath;

  // Return new path for error message
  return newPath;
}

let configInstance: RuntimeConfig | null = null;
let lastConfigPath: string | undefined;

/**
 * Check if the config singleton has been initialized.
 */
export function isConfigInitialized(): boolean {
  return configInstance !== null;
}

/**
 * Get the singleton config instance. Initializes on first call.
 * @throws If config has not been initialized — call initConfig() first.
 */
export function getConfig(): RuntimeConfig {
  if (!configInstance) {
    throw new Error(
      'Config not initialized. Call initConfig() before getConfig().',
    );
  }
  return configInstance;
}

/**
 * Initialize the config singleton. Must be called once at startup.
 * @param configPath - Optional explicit path to a config file.
 */
export function initConfig(configPath?: string): RuntimeConfig {
  lastConfigPath = configPath;
  configInstance = loadConfig(configPath);
  return configInstance;
}

/**
 * Reload the config singleton from the last-used config path.
 * Call after mutating state that affects resolved config (e.g., key rotation).
 */
export function resetConfig(): void {
  configInstance = loadConfig(lastConfigPath);
  for (const listener of reloadListeners) listener(configInstance);
}

/** What runs after each {@link resetConfig}. */
const reloadListeners = new Set<(config: RuntimeConfig) => void>();

/**
 * Run a listener after each config reload ({@link resetConfig}): a config
 * apply, a key rotation or any other change written to the file.
 *
 * @param listener - Called with the reloaded config; must not throw.
 * @returns A function that removes the listener.
 */
export function onConfigReload(
  listener: (config: RuntimeConfig) => void,
): () => void {
  reloadListeners.add(listener);
  return () => {
    reloadListeners.delete(listener);
  };
}

/**
 * Clear the config singleton (for testing only).
 */
export function clearConfig(): void {
  configInstance = null;
}
