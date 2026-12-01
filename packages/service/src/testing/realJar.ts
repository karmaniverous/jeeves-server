/**
 * The real PlantUML jar in end-to-end tests: where the bundled jar is, whether Java and the jar are there to run (tests skip otherwise), and rewriting the running config to render with it and no PlantUML server. Reads files, spawns `java -version` once. Test-only.
 *
 * @packageDocumentation
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

import { getConfig, initConfig } from '../config/index.js';
import { DEFAULT_JAVA } from '../services/plantumlJar.js';

/** The jar the postinstall script fetches. */
export const REAL_JAR = path.resolve(
  import.meta.dirname,
  '..',
  '..',
  'vendor',
  'plantuml.jar',
);

/** Java runs and the jar is there. */
export const realJarReady =
  fs.existsSync(REAL_JAR) && spawnSync(DEFAULT_JAVA, ['-version']).status === 0;

/** The running config file's contents. */
export const readConfigFile = (): Record<string, unknown> =>
  JSON.parse(fs.readFileSync(getConfig().configPath, 'utf8')) as Record<
    string,
    unknown
  >;

/**
 * Rewrite the running config as `base` with the real jar, no servers, and
 * `extra` on top, and reload it.
 *
 * @param base - The config to start from.
 * @param extra - Top-level keys to set as well.
 */
export function useRealJar(
  base: Record<string, unknown>,
  extra: Record<string, unknown> = {},
): void {
  const { configPath } = getConfig();
  fs.writeFileSync(
    configPath,
    JSON.stringify({
      ...base,
      plantuml: { jarPath: REAL_JAR, servers: [] },
      ...extra,
    }),
  );
  initConfig(configPath);
}
