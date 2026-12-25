/**
 * Loads `@karmaniverous/jeeves-server-claude` for generation (spec 3.20 Design 1, Decisions 176, 177, 185): from `claude.pluginDir` or beside the service, once at start, and checks it against the service's optional peer range and the service against the package's `jeevesServer` range. Reads the file system and imports the package.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import type * as ClaudePackage from '@karmaniverous/jeeves-server-claude';
import semver from 'semver';

import { errorText } from '../../util/errorText.js';

/** The plugin package's name. */
export const PLUGIN_PACKAGE = '@karmaniverous/jeeves-server-claude';

/** What building `jeeves-admin` uses of the package. */
export type AdminModule = Pick<
  typeof ClaudePackage,
  'generateAdmin' | 'readToolsFiles'
>;

/** What generation uses of the package. */
export type PluginModule = Pick<
  typeof ClaudePackage,
  'generate' | 'packageRoot' | 'readPackageFiles' | 'readTree'
> &
  // From 0.5.0: the service admits older versions of the package.
  Partial<AdminModule>;

/** The package, loaded and in range. */
export interface LoadedPlugin {
  /** Its exports. */
  module: PluginModule;
  /** Its root folder. */
  root: string;
  /** Its version. */
  version: string;
  /** It is this repository's own `packages/claude`: the ranges went unchecked. */
  workspace: boolean;
}

/** Why no plugin is served, for the dashboard. */
export interface PluginRefusal {
  /** What went wrong. */
  reason: 'missing' | 'outOfRange' | 'serverOutOfRange';
  /** What to show the operator. */
  message: string;
}

/** The package as loaded, or why not. */
export type PluginLoad =
  { ok: true; plugin: LoadedPlugin } | { ok: false; refusal: PluginRefusal };

/** The parts of a `package.json` read here. */
interface Manifest {
  name?: unknown;
  version?: unknown;
  jeevesServer?: unknown;
  main?: unknown;
  exports?: unknown;
}

/**
 * A folder's `package.json`.
 *
 * @param root - The folder.
 * @returns Its manifest.
 */
const manifestOf = (root: string): Manifest =>
  JSON.parse(
    fs.readFileSync(path.join(root, 'package.json'), 'utf8'),
  ) as Manifest;

/**
 * The ESM entry a package folder exports at `.`: `exports['.'].import`
 * (its `default` when conditional), else `main`.
 *
 * @param root - The package's root.
 * @param manifest - Its `package.json`.
 * @returns The entry's absolute path.
 * @throws Error when it names none.
 */
export function entryOf(root: string, manifest: Manifest): string {
  const dot = (manifest.exports as Record<string, unknown> | undefined)?.['.'];
  const importEntry = (dot as { import?: unknown } | undefined)?.import;
  const entry =
    typeof importEntry === 'string'
      ? importEntry
      : (importEntry as { default?: unknown } | undefined)?.default;
  const chosen = typeof entry === 'string' ? entry : manifest.main;
  if (typeof chosen !== 'string')
    throw new Error(`${root}/package.json names no ESM entry.`);
  return path.join(root, chosen);
}

/**
 * Why a package version can't be used with this service, if it can't.
 *
 * @param input - The package's version and `jeevesServer` range, the
 *   service's peer range on it and the service's own version.
 * @returns The refusal, or undefined when both ranges admit it.
 */
export function rangeRefusal(input: {
  version: string;
  jeevesServer: unknown;
  peerRange: string;
  serviceVersion: string;
}): PluginRefusal | undefined {
  const { version, jeevesServer, peerRange, serviceVersion } = input;
  // A pre-release counts within a range, but a pre-release of the range's
  // upper bound (0.2.0-rc.1 under <0.2.0) doesn't: its release must be in
  // too, unless the range names that pre-release's own triple (a pinned rc).
  const admits = (v: string, range: string) => {
    const parsed = semver.parse(v);
    if (parsed === null) return false;
    const release = `${String(parsed.major)}.${String(parsed.minor)}.${String(parsed.patch)}`;
    return (
      semver.satisfies(parsed, range, { includePrerelease: true }) &&
      (semver.satisfies(release, range) || semver.satisfies(parsed, range))
    );
  };
  if (!admits(version, peerRange))
    return {
      reason: 'outOfRange',
      message: `${PLUGIN_PACKAGE} ${version} is outside this service's range ${peerRange}: install a version in it and restart the service.`,
    };
  if (typeof jeevesServer !== 'string' || !admits(serviceVersion, jeevesServer))
    return {
      reason: 'serverOutOfRange',
      message: `${PLUGIN_PACKAGE} ${version} supports jeeves-server ${String(jeevesServer)}, not ${serviceVersion}: install a version that supports it and restart the service.`,
    };
  return undefined;
}

/** How {@link loadPlugin} imports a module (tests replace it). */
export type Importer = (specifier: string) => Promise<unknown>;

/**
 * Whether two paths name the same folder.
 *
 * @param a - A path.
 * @param b - Another.
 * @returns True when both resolve to one real path.
 */
function samePath(a: string, b: string): boolean {
  try {
    return fs.realpathSync.native(a) === fs.realpathSync.native(b);
  } catch {
    return false;
  }
}

/**
 * Loads the plugin package and checks both ranges, unless it is the
 * workspace's own package: a checkout's service and plugin come from one
 * commit, whatever their unreleased versions say (owner, 2026-12-14).
 *
 * @param options - `pluginDir` (`claude.pluginDir`), the service's peer range
 *   on the package and its own version, `workspaceDir` (where a checkout's
 *   own plugin package is); `importer` for tests.
 * @returns The package, or why none is served.
 */
export async function loadPlugin(options: {
  pluginDir?: string;
  peerRange: string;
  serviceVersion: string;
  workspaceDir?: string;
  importer?: Importer;
}): Promise<PluginLoad> {
  const importer: Importer =
    options.importer ?? ((specifier) => import(specifier));
  let module: PluginModule;
  let root: string;
  try {
    if (options.pluginDir) {
      root = options.pluginDir;
      const entry = entryOf(root, manifestOf(root));
      module = (await importer(pathToFileURL(entry).href)) as PluginModule;
    } else {
      module = (await importer(PLUGIN_PACKAGE)) as PluginModule;
      root = module.packageRoot();
    }
  } catch (error) {
    const where = options.pluginDir ?? 'beside the service';
    return {
      ok: false,
      refusal: {
        reason: 'missing',
        message: `${PLUGIN_PACKAGE} could not be loaded from ${where} (${errorText(error)}): install it globally beside the service, or set claude.pluginDir, and restart the service.`,
      },
    };
  }
  const manifest = manifestOf(root);
  const version = typeof manifest.version === 'string' ? manifest.version : '';
  const workspace =
    options.workspaceDir !== undefined && samePath(root, options.workspaceDir);
  const refusal = workspace
    ? undefined
    : rangeRefusal({
        version,
        jeevesServer: manifest.jeevesServer,
        peerRange: options.peerRange,
        serviceVersion: options.serviceVersion,
      });
  return refusal
    ? { ok: false, refusal }
    : { ok: true, plugin: { module, root, version, workspace } };
}
