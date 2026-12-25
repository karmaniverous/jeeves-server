/**
 * Reads the hooks' instance file (`hooks/instance.json`, beside the hook scripts) and the plugin's own version (`.claude-plugin/plugin.json`). Reads the file system; a missing or invalid file reads as `null`.
 *
 * @packageDocumentation
 */

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { z } from 'zod';

import {
  type InstanceFile,
  instanceFileSchema,
} from '../contracts/instanceFile.js';
import { parseJson } from './json.js';

/**
 * A JSON file's value.
 *
 * @param path - The file.
 * @returns Its value, or `undefined` when it can't be read or parsed.
 */
export const readJson = async (path: string): Promise<unknown> => {
  try {
    return parseJson(await readFile(path, 'utf8'));
  } catch {
    return undefined;
  }
};

/**
 * A plugin's instance file, by its contract.
 *
 * @param hooksDir - The plugin's `hooks/` folder.
 * @param schema - The contract.
 * @returns The instance file, or `null` when it is missing or invalid.
 */
export const readInstanceFile = async <T extends z.ZodType>(
  hooksDir: string,
  schema: T,
): Promise<z.output<T> | null> => {
  const parsed = schema.safeParse(
    await readJson(join(hooksDir, 'instance.json')),
  );
  return parsed.success ? parsed.data : null;
};

/**
 * The instance plugin's instance file.
 *
 * @param hooksDir - The plugin's `hooks/` folder.
 * @returns The instance file, or `null` when it is missing or invalid.
 */
export const readInstance = (hooksDir: string): Promise<InstanceFile | null> =>
  readInstanceFile(hooksDir, instanceFileSchema);

/**
 * The installed plugin's version, from its own manifest.
 *
 * @param hooksDir - The plugin's `hooks/` folder.
 * @returns The version, or `null` when the manifest has none.
 */
export const readPluginVersion = async (
  hooksDir: string,
): Promise<string | null> => {
  const manifest = await readJson(
    join(hooksDir, '..', '.claude-plugin', 'plugin.json'),
  );
  const version =
    typeof manifest === 'object' && manifest !== null && 'version' in manifest
      ? manifest.version
      : undefined;
  return typeof version === 'string' && version ? version : null;
};
