/**
 * Test helper for the 3.19 tests on the MCP wire: patch the loaded config file and reload it. Rewrites the wire config file. Test-only.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';

import { getConfig, initConfig } from '../config/index.js';

/**
 * Patch the loaded config file and reload it.
 *
 * @param patch - Top-level keys to set.
 */
export function patchConfig(patch: Record<string, unknown>): void {
  const configPath = getConfig().configPath;
  const config = JSON.parse(fs.readFileSync(configPath, 'utf8')) as Record<
    string,
    unknown
  >;
  fs.writeFileSync(configPath, JSON.stringify({ ...config, ...patch }));
  initConfig(configPath);
}
