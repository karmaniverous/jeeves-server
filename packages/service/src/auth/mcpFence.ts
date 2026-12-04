/**
 * The MCP fence (Decision 71): what every MCP-key identity is kept away from, whatever the insider's own scopes. Built-in protected paths (the config file the service loaded with its companions, the export cache and the diagram cache; read and write alike) as one scope object, plus the `mcp.scopes` value of the instance as another. Each object must pass on its own, so neither an insider's explicit `allow` nor `mcp.scopes` can punch through the protected paths. Computed once per config load.
 *
 * @packageDocumentation
 */

import path from 'node:path';

import { diagramCacheDir, exportCacheDir } from '../config/cachePaths.js';
import type { NormalizedScopes, RuntimeConfig } from '../config/types.js';
import { getRoots, type RootEntry } from '../util/platform.js';
import { browsePathsOf, realPathOfNearest } from './resolvedScope.js';
import type { ScopeList } from './scopeAccess.js';

/** Characters a glob pattern reads as syntax, escaped in a literal path. */
const GLOB_SYNTAX = /[\\*?[\]{}()!+@]/g;

/**
 * A browse path as a glob pattern that matches only that path.
 *
 * @param urlPath - The browse path.
 * @returns The pattern.
 */
const literalPattern = (urlPath: string): string =>
  urlPath.replace(GLOB_SYNTAX, (c) => `\\${c}`);

/**
 * How a protected path is fenced: a file as itself, a folder with
 * everything below it, or `temps`: the atomic-write temporary files of a
 * file (`.<name>.<hex>.tmp` in its folder, `util/atomicWrite.ts`).
 */
type ProtectedKind = 'file' | 'folder' | 'temps';

/** A protected path: where it is and how it is fenced. */
interface ProtectedPath {
  /** Absolute file system path. */
  fsPath: string;
  /** How it is fenced. */
  kind: ProtectedKind;
}

/**
 * The pattern of one protected path, spelt as a browse path.
 *
 * @param urlPath - The browse path, no trailing `/`.
 * @param kind - How it is fenced.
 * @returns The pattern.
 */
function patternOf(urlPath: string, kind: ProtectedKind): string {
  if (kind !== 'temps') {
    const pattern = literalPattern(urlPath);
    return kind === 'folder' ? `${pattern}/**` : pattern;
  }
  const slash = urlPath.lastIndexOf('/');
  const folder = literalPattern(urlPath.slice(0, slash));
  return `${folder}/.${literalPattern(urlPath.slice(slash + 1))}.*.tmp`;
}

/**
 * The built-in protected paths as browse-path patterns: a folder as
 * `/<root>/<path>/**` (which matches the folder itself), a file as itself,
 * a file's atomic-write temporary files as `.<name>.*.tmp` beside it.
 * Spelt under every root whose configured or real folder holds the path,
 * by the mapper requests resolve through (`browsePathsOf`), so a request
 * that resolves to a protected path always matches; a path under no root
 * keeps its file system spelling, which a link into it from a root resolves
 * to. Known limit: the patterns use the roots of the config load, so on
 * Windows a drive mapped later to the share of a protected UNC path (a
 * config loaded as `\\server\share\…`) is not fenced until the next load.
 *
 * @param paths - The protected paths.
 * @param roots - The roots ({@link getRoots}).
 * @param platform - The platform (default: this process's).
 * @returns The patterns.
 */
export function protectedPatterns(
  paths: readonly ProtectedPath[],
  roots: RootEntry[],
  platform: NodeJS.Platform = process.platform,
): string[] {
  return paths.flatMap(({ fsPath, kind }) =>
    browsePathsOf(fsPath, roots, platform).map((urlPath) =>
      patternOf(urlPath.replace(/\/+$/, ''), kind),
    ),
  );
}

/**
 * A path as given (resolved) and as its real path when a link leads to it.
 *
 * @param p - The path.
 * @returns One or two paths of the same kind.
 */
const withRealPath = ({ fsPath, kind }: ProtectedPath): ProtectedPath[] => {
  const given = path.resolve(fsPath);
  const real = realPathOfNearest(given);
  return (real === given ? [given] : [given, real]).map((p) => ({
    fsPath: p,
    kind,
  }));
};

/**
 * The server's own files: the config file it was loaded from and its two
 * cache folders, each as given and as its real path. File and folder
 * operations refuse them for every caller (`services/pathGuards.ts`).
 *
 * @param config - Runtime config.
 * @returns The paths.
 */
export function serverOwnPaths(config: RuntimeConfig): ProtectedPath[] {
  return [
    { fsPath: config.configPath, kind: 'file' as const },
    { fsPath: exportCacheDir(config.exportCachePath), kind: 'folder' as const },
    {
      fsPath: diagramCacheDir(config.diagramCachePath),
      kind: 'folder' as const,
    },
  ].flatMap(withRealPath);
}

/**
 * The built-in protected paths of a config: the server's own files
 * ({@link serverOwnPaths}) and the config file's companions: jeeves' lock
 * folder `<config>.lock` and its `<config>.lock.takeover` guard (an MCP key
 * holding the lock blocked revocation and key rotation) and the
 * atomic-write temporary files, which hold every secret if a write dies
 * (T30, #351 finding 2).
 *
 * @param config - Runtime config.
 * @returns The paths.
 */
export function builtInProtectedPaths(config: RuntimeConfig): ProtectedPath[] {
  const lock = `${config.configPath}.lock`;
  const companions: ProtectedPath[] = [
    { fsPath: lock, kind: 'folder' },
    { fsPath: `${lock}.takeover`, kind: 'folder' },
    { fsPath: config.configPath, kind: 'temps' },
  ];
  return [...serverOwnPaths(config), ...companions.flatMap(withRealPath)];
}

/** The fence of each config object: computed once per config load. */
const fences = new WeakMap<RuntimeConfig, ScopeList>();

/**
 * The MCP fence of a config: the protected-paths scope object (everything
 * but the built-in protected paths), then `mcp.scopes` when set. Never
 * empty, so an MCP key is always a scoped identity.
 *
 * @param config - Runtime config.
 * @returns The fence.
 */
export function mcpFence(config: RuntimeConfig): ScopeList {
  const cached = fences.get(config);
  if (cached) return cached;
  const protectedScopes: NormalizedScopes = {
    allow: ['/**'],
    deny: protectedPatterns(
      builtInProtectedPaths(config),
      getRoots(config.roots),
    ),
    explicitAllow: [],
    explicitDeny: [],
  };
  const fence: ScopeList = config.mcp.scopes
    ? [protectedScopes, config.mcp.scopes]
    : [protectedScopes];
  fences.set(config, fence);
  return fence;
}
