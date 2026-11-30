/**
 * The MCP fence (Decision 71): what every MCP-key identity is kept away from, whatever the insider's own scopes. Built-in protected paths (the config file the service loaded, the export cache and the diagram cache; read and write alike) as one scope object, plus the `mcp.scopes` value of the instance as another. Each object must pass on its own, so neither an insider's explicit `allow` nor `mcp.scopes` can punch through the protected paths. Computed once per config load.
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

/** A protected path: where it is and whether it is a folder. */
interface ProtectedPath {
  /** Absolute file system path. */
  fsPath: string;
  /** True for a folder: everything below it is protected too. */
  folder: boolean;
}

/**
 * The built-in protected paths as browse-path patterns: a folder as
 * `/<root>/<path>/**` (which matches the folder itself), a file as itself.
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
  return paths.flatMap(({ fsPath, folder }) =>
    browsePathsOf(fsPath, roots, platform).map((urlPath) => {
      const pattern = literalPattern(urlPath.replace(/\/+$/, ''));
      return folder ? `${pattern}/**` : pattern;
    }),
  );
}

/**
 * The built-in protected paths of a config: the file it was loaded from
 * and its two cache folders, each as given (resolved) and as its real path
 * when a link leads to it.
 *
 * @param config - Runtime config.
 * @returns The paths.
 */
export function builtInProtectedPaths(config: RuntimeConfig): ProtectedPath[] {
  const paths: ProtectedPath[] = [
    { fsPath: config.configPath, folder: false },
    { fsPath: exportCacheDir(config.exportCachePath), folder: true },
    { fsPath: diagramCacheDir(config.diagramCachePath), folder: true },
  ];
  return paths.flatMap(({ fsPath, folder }) => {
    const given = path.resolve(fsPath);
    const real = realPathOfNearest(given);
    return (real === given ? [given] : [given, real]).map((p) => ({
      fsPath: p,
      folder,
    }));
  });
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
