/**
 * A temporary installed plugin for hook tests: a `hooks/` folder with the instance file and a manifest beside it, and a home folder for the state. Writes under the OS temp folder. Test support only.
 *
 * @packageDocumentation
 */

import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { InstanceFile } from '../contracts/instanceFile.js';

/** The instance file the plugin carries. */
export const INSTANCE: InstanceFile = {
  v: 1,
  plugin: 'jeeves-example-com',
  publicUrl: 'https://jeeves.example.com',
  publicHost: 'jeeves.example.com',
  displayName: 'Jeeves (jeeves.example.com)',
  serverRange: '>=3.20.0-0 <4.0.0',
  description: 'A test corpus.',
};

/** The plugin's version in its manifest. */
export const VERSION = '0.1.0+abcdef12';

/** A temporary plugin and home. */
export interface TempPlugin {
  /** The plugin's `hooks/` folder. */
  hooksDir: string;
  /** The home folder whose `.claude/jeeves/` holds the state. */
  home: string;
  /** The plugin's state folder under `home`. */
  stateDir: string;
  /** Removes everything. */
  remove: () => Promise<void>;
}

/**
 * Creates a temporary plugin.
 *
 * @param files - What to write: the instance file and manifest, either left
 *   out by `null`.
 * @returns The plugin.
 */
export const tempPlugin = async (
  files: { instance?: unknown; manifest?: unknown } = {},
): Promise<TempPlugin> => {
  const root = await mkdtemp(join(tmpdir(), 'jeeves-hooks-'));
  const hooksDir = join(root, 'plugin', 'hooks');
  await mkdir(hooksDir, { recursive: true });
  await mkdir(join(root, 'plugin', '.claude-plugin'));
  const instance = files.instance === undefined ? INSTANCE : files.instance;
  if (instance !== null)
    await writeFile(join(hooksDir, 'instance.json'), JSON.stringify(instance));
  const manifest =
    files.manifest === undefined
      ? { name: INSTANCE.plugin, version: VERSION }
      : files.manifest;
  if (manifest !== null)
    await writeFile(
      join(root, 'plugin', '.claude-plugin', 'plugin.json'),
      JSON.stringify(manifest),
    );
  const home = join(root, 'home');
  return {
    hooksDir,
    home,
    stateDir: join(home, '.claude', 'jeeves', INSTANCE.plugin),
    remove: () => rm(root, { recursive: true, force: true }),
  };
};
