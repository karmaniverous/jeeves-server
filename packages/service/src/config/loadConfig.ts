/**
 * Reads a config file: finds it (moving one of the old convention), parses the JSON, strips deprecated settings and substitutes environment variables, validates with Zod and resolves the runtime config (`resolve.ts`). Holds no state: the running config is in `index.ts`. Reads the file system.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { ConfigFileError, jsonProblem } from './configFileError.js';
import {
  deprecatedSettingWarning,
  readConfigSettings,
} from './deprecatedSettings.js';
import { migrateConfigPath } from './migration.js';
import { buildRuntimeConfig } from './resolve.js';
import { jeevesConfigSchema } from './schema.js';
import { pageDenyWarnings } from './scopeWarnings.js';
import type { RuntimeConfig } from './types.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../../..');

/** Whether a parsed file is an object, as a config must be. */
const isJsonObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

/**
 * Load and validate jeeves-server configuration from a JSON file.
 *
 * @param configPath - Optional explicit path to a config file.
 * @returns Resolved runtime configuration.
 */
export function loadConfig(configPath?: string): RuntimeConfig {
  const file = configFileOf(configPath);
  return parseConfig(file, fs.readFileSync(file, 'utf8'));
}

/**
 * The config file to load: the given one, moved to the new convention when
 * it follows the old one, or the default.
 *
 * @param configPath - Optional explicit path to a config file.
 * @returns Its path.
 * @throws When there is no such file, or it is no JSON file.
 */
export function configFileOf(configPath?: string): string {
  const resolvedPath = configPath
    ? migrateConfigPath(configPath)
    : findDefaultConfig();

  if (!fs.existsSync(resolvedPath)) {
    throw new ConfigFileError(
      `Configuration file not found: ${resolvedPath}\n` +
        `Create a jeeves-server config.json file or pass --config <path>.`,
      'The config file is missing',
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
  return resolvedPath;
}

/**
 * Parse a config file's text, unvalidated.
 *
 * @param file - The file, for messages.
 * @param text - Its text.
 * @returns The object it holds.
 * @throws {@link ConfigFileError} when it isn't a JSON object; no part of
 *   the error quotes the text.
 */
export function parseConfigJson(
  file: string,
  text: string,
): Record<string, unknown> {
  let parsed: unknown;
  let problem: string | undefined;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    problem = jsonProblem(text, err);
  }
  if (problem !== undefined)
    throw new ConfigFileError(
      `Failed to parse config file ${file}: ${problem}`,
      `Not valid JSON: ${problem}`,
    );
  if (!isJsonObject(parsed))
    throw new ConfigFileError(
      `Config file ${file} is not a JSON object`,
      'Not a JSON object',
    );
  return parsed;
}

/**
 * Validate a config file's text and resolve it.
 *
 * @param resolvedPath - The file, for messages and `configPath`.
 * @param text - Its text.
 * @returns Resolved runtime configuration.
 * @throws {@link ConfigFileError} when the text isn't a valid config.
 */
export function parseConfig(resolvedPath: string, text: string): RuntimeConfig {
  const rawConfig = parseConfigJson(resolvedPath, text);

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
    throw new ConfigFileError(
      `Invalid configuration in ${resolvedPath}:\n${issues}`,
      `Invalid configuration:\n${issues}`,
    );
  }

  for (const warning of pageDenyWarnings(parseResult.data))
    console.warn(`[jeeves-server] ${warning}`);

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
