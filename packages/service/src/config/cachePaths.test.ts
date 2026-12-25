/**
 * Where the export and diagram caches live: the configured folder, else the default folder under the working directory, always absolute. The caches and the guards of the server's own files share these answers.
 */

import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { diagramCacheDir, exportCacheDir } from './cachePaths.js';

describe('cache folders', () => {
  it('default to folders under the working directory', () => {
    expect(exportCacheDir()).toBe(path.join(process.cwd(), '.export-cache'));
    expect(diagramCacheDir()).toBe(path.join(process.cwd(), '.diagram-cache'));
  });

  it('resolve a configured folder, relative to the working directory', () => {
    expect(exportCacheDir('cache/exports')).toBe(
      path.join(process.cwd(), 'cache', 'exports'),
    );
    const absolute = path.resolve('/srv/diagrams');
    expect(diagramCacheDir(absolute)).toBe(absolute);
  });
});
