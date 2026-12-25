/**
 * Where the export and diagram caches live: the configured directory, else a default folder under the working directory, resolved to an absolute path. One answer for the caches themselves and for the guards that keep file operations off them (`services/serverOwnPaths.ts`). Pure apart from reading the working directory.
 *
 * @packageDocumentation
 */

import path from 'node:path';

/** Default export cache folder, under the working directory. */
const DEFAULT_EXPORT_CACHE_DIR = '.export-cache';

/** Default diagram cache folder, under the working directory. */
const DEFAULT_DIAGRAM_CACHE_DIR = '.diagram-cache';

/**
 * The export cache directory.
 *
 * @param configured - `exportCachePath`, when set.
 * @returns Its absolute path.
 */
export const exportCacheDir = (configured?: string): string =>
  path.resolve(configured ?? DEFAULT_EXPORT_CACHE_DIR);

/**
 * The diagram cache directory.
 *
 * @param configured - `diagramCachePath`, when set.
 * @returns Its absolute path.
 */
export const diagramCacheDir = (configured?: string): string =>
  path.resolve(configured ?? DEFAULT_DIAGRAM_CACHE_DIR);
