/**
 * Platform abstraction for filesystem operations.
 *
 * Handles the differences between Windows (drive letters, backslashes)
 * and Linux (mount points, forward slashes) for URL path ↔ filesystem path conversion.
 */

import fs from 'node:fs';
import path from 'node:path';

export interface RootEntry {
  /** URL-safe identifier (drive letter lowercase on Windows, mount name on Linux) */
  id: string;
  /** Display label */
  label: string;
  /** Filesystem path */
  fsPath: string;
}

/**
 * Discover available filesystem roots.
 * Windows: enumerate accessible drive letters.
 * Linux: return configured roots or default to `{ id: 'root', fsPath: '/' }`.
 *
 * @param configuredRoots - The `roots` config (Linux only).
 * @param platform - The platform (default: this process's).
 * @returns The roots.
 */
export function getRoots(
  configuredRoots?: Record<string, string>,
  platform: NodeJS.Platform = process.platform,
): RootEntry[] {
  if (platform === 'win32') {
    const roots: RootEntry[] = [];
    for (let code = 65; code <= 90; code++) {
      const letter = String.fromCharCode(code);
      const drivePath = `${letter}:\\`;
      try {
        fs.accessSync(drivePath, fs.constants.R_OK);
        roots.push({
          id: letter.toLowerCase(),
          label: `${letter}:`,
          fsPath: drivePath,
        });
      } catch {
        // Drive not accessible
      }
    }
    return roots;
  }

  // Linux: use configured roots or default to filesystem root
  if (configuredRoots && Object.keys(configuredRoots).length > 0) {
    return Object.entries(configuredRoots).map(([id, fsPath]) => ({
      id,
      label: fsPath,
      fsPath: fsPath.endsWith('/') ? fsPath : fsPath + '/',
    }));
  }

  return [{ id: 'root', label: '/', fsPath: '/' }];
}

/**
 * Convert a URL path to a filesystem path.
 *
 * URL paths use forward slashes and start with the root id:
 *   Windows: /e/jeeves-server/README.md → E:\\jeeves-server\\README.md
 *   Linux:   /docs/README.md → /srv/docs/README.md (root `docs` at `/srv/docs`)
 *            /root/home/me/a.md → /home/me/a.md (the default root `root` at `/`)
 *
 * @param urlPath - The URL path.
 * @param roots - The roots ({@link getRoots}).
 * @param platform - The platform (default: this process's).
 * @returns The filesystem path, or `null` when no root matches.
 */
export function urlPathToFs(
  urlPath: string,
  roots: RootEntry[],
  platform: NodeJS.Platform = process.platform,
): string | null {
  const normalized = urlPath.replace(/^\/+/, '');
  if (!normalized) return null;

  if (platform === 'win32') {
    // First segment is the drive letter
    const slashIdx = normalized.indexOf('/');
    const driveLetter =
      slashIdx >= 0 ? normalized.substring(0, slashIdx) : normalized;
    const rest = slashIdx >= 0 ? normalized.substring(slashIdx + 1) : '';

    if (driveLetter.length !== 1) return null;
    const fsPath = `${driveLetter.toUpperCase()}:\\${rest.replace(/\//g, '\\')}`;
    return fsPath;
  }

  // Linux: match against configured roots
  for (const root of roots) {
    if (normalized.startsWith(root.id + '/') || normalized === root.id) {
      const rest = normalized.substring(root.id.length);
      // rest starts with '/' or is empty
      const fsPath = root.fsPath.replace(/\/+$/, '') + (rest || '/');
      return fsPath;
    }
  }

  return null;
}

/**
 * The URL path of a filesystem path under one of the roots, or `null` when
 * it lies under none. The inverse of {@link urlPathToFs}: on Linux every
 * root, the default `root` at `/` included, keeps its id (#293).
 *
 * @param fsPath - The filesystem path.
 * @param roots - The roots ({@link getRoots}).
 * @param platform - The platform (default: this process's).
 * @returns The URL path, or `null`.
 */
export function rootUrlOf(
  fsPath: string,
  roots: RootEntry[],
  platform: NodeJS.Platform = process.platform,
): string | null {
  if (platform === 'win32') {
    if (!/^[A-Za-z]:/.test(fsPath)) return null;
    return (
      '/' +
      fsPath
        .replace(/\\/g, '/')
        .replace(/^([A-Za-z]):/, (_, d: string) => d.toLowerCase())
    );
  }

  for (const root of roots) {
    const rootFs = root.fsPath.replace(/\/+$/, '');
    if (fsPath === rootFs || fsPath.startsWith(rootFs + '/')) {
      // rest starts with '/' or is empty; the root itself is `/<id>`, as
      // urlPathToFs reads it (also for a root at `/`).
      const rest = fsPath.substring(rootFs.length);
      return '/' + root.id + (rest === '/' ? '' : rest);
    }
  }
  return null;
}

/**
 * Convert a filesystem path to a URL path ({@link rootUrlOf}), falling back
 * to the path itself with forward slashes when it lies under no root.
 *
 * Windows: E:\\jeeves-server\\README.md → /e/jeeves-server/README.md
 * Linux:   /home/me/a.md → /root/home/me/a.md (the default root)
 *
 * @param fsPath - The filesystem path.
 * @param roots - The roots ({@link getRoots}).
 * @param platform - The platform (default: this process's).
 * @returns The URL path.
 */
export function fsPathToUrl(
  fsPath: string,
  roots: RootEntry[],
  platform: NodeJS.Platform = process.platform,
): string {
  return rootUrlOf(fsPath, roots, platform) ?? fsPath.replace(/\\/g, '/');
}

/**
 * Encode a URL path segment-by-segment for safe use in URIs.
 *
 * Splits on `/`, applies `encodeURIComponent` to each non-empty segment,
 * and rejoins. Preserves leading slash if present.
 */
export function encodeUrlPath(urlPath: string): string {
  const hasLeadingSlash = urlPath.startsWith('/');
  const encoded = urlPath
    .split('/')
    .map((segment) => (segment ? encodeURIComponent(segment) : segment))
    .join('/');
  return hasLeadingSlash && !encoded.startsWith('/') ? '/' + encoded : encoded;
}

/**
 * Split a filesystem path into breadcrumb parts.
 * Returns [\{label, urlPath\}] from root to leaf.
 *
 * @param fsPath - The filesystem path.
 * @param roots - The roots ({@link getRoots}).
 * @param platform - The platform (default: this process's).
 * @returns The parts.
 */
export function breadcrumbParts(
  fsPath: string,
  roots: RootEntry[],
  platform: NodeJS.Platform = process.platform,
): { label: string; path: string }[] {
  const urlPath = fsPathToUrl(fsPath, roots, platform);
  const parts = urlPath
    .replace(/^\/+/, '')
    .split('/')
    .filter((p) => p);

  return parts.map((_part, i) => {
    const accumulated = parts.slice(0, i + 1).join('/');
    return { label: parts[i], path: accumulated };
  });
}

/**
 * Recursively calculate total size of a directory in bytes.
 *
 * When `includeFile` is given, only files for which it returns true count;
 * it receives each file's `/`-separated path relative to `dirPath`.
 */
export function getDirSize(
  dirPath: string,
  includeFile?: (relativePath: string) => boolean,
  relativeDir = '',
): number {
  let totalSize = 0;
  try {
    const entries = fs.readdirSync(dirPath, { withFileTypes: true });
    for (const entry of entries) {
      const entryPath = path.join(dirPath, entry.name);
      const relativePath = relativeDir + entry.name;
      try {
        if (entry.isDirectory()) {
          totalSize += getDirSize(entryPath, includeFile, relativePath + '/');
        } else if (!includeFile || includeFile(relativePath)) {
          const s = fs.statSync(entryPath);
          totalSize += s.size;
        }
      } catch {
        /* skip inaccessible */
      }
    }
  } catch {
    /* skip inaccessible */
  }
  return totalSize;
}
