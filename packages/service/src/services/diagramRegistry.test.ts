// @vitest-environment node
/**
 * #294: the embedded-diagram source registry survives a restart (sources
 * are stored under the diagram cache) and expires by TTL.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type * as Registry from './diagramRegistry.js';

type Registry = typeof Registry;

let dir: string;

/** A fresh server process: new module state, the same cache directory. */
async function boot(withCache = true): Promise<Registry> {
  vi.resetModules();
  const cache = await import('./diagramCache.js');
  if (withCache) cache.initDiagramCache(dir);
  return import('./diagramRegistry.js');
}

const HASH = 'a'.repeat(64);
const ENTRY = {
  source: '@startuml\n!include s.iuml\n@enduml',
  contextDir: '/d',
};
const sourceFile = () => path.join(dir, 'sources', `${HASH}.json`);

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'diagram-registry-'));
});

afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('diagram source registry (#294)', () => {
  it('stores each source under the diagram cache and recalls it after a restart', async () => {
    const before = await boot();
    before.rememberDiagramSource(HASH, ENTRY);
    expect(JSON.parse(fs.readFileSync(sourceFile(), 'utf8'))).toEqual(ENTRY);

    const after = await boot();
    expect(after.recallDiagramSource(HASH)).toEqual(ENTRY);
    expect(after.recallDiagramSource('b'.repeat(64))).toBeNull();
  });

  it('forgets a stored source once its TTL has passed', async () => {
    const registry = await boot();
    registry.rememberDiagramSource(HASH, ENTRY);
    const { mtimeMs } = fs.statSync(sourceFile());

    const later = await boot();
    expect(
      later.recallDiagramSource(HASH, mtimeMs + later.SOURCE_TTL_MS - 1000),
    ).toEqual(ENTRY);
    const expired = await boot();
    expect(
      expired.recallDiagramSource(HASH, mtimeMs + expired.SOURCE_TTL_MS + 1000),
    ).toBeNull();
  });

  it('serves from memory, and stores again only after the memory TTL', async () => {
    const registry = await boot();
    registry.rememberDiagramSource(HASH, ENTRY, 0);
    const old = new Date(Date.now() - 24 * 60 * 60 * 1000);
    fs.utimesSync(sourceFile(), old, old);

    registry.rememberDiagramSource(HASH, ENTRY, registry.MEMORY_TTL_MS - 1);
    expect(fs.statSync(sourceFile()).mtimeMs).toBe(old.getTime());

    // The rendered document restarts the stored source's TTL.
    registry.rememberDiagramSource(HASH, ENTRY, registry.MEMORY_TTL_MS);
    expect(fs.statSync(sourceFile()).mtimeMs).toBeGreaterThan(old.getTime());
  });

  it('a render after a restart restarts the stored TTL at once', async () => {
    (await boot()).rememberDiagramSource(HASH, ENTRY);
    const old = new Date(Date.now() - 20 * 24 * 60 * 60 * 1000);
    fs.utimesSync(sourceFile(), old, old);

    const after = await boot();
    const now = Date.now();
    expect(after.recallDiagramSource(HASH, now)).toEqual(ENTRY);
    after.rememberDiagramSource(HASH, ENTRY, now + 1000);
    expect(fs.statSync(sourceFile()).mtimeMs).toBeGreaterThan(old.getTime());
  });

  it('carries on when even the cleanup of a failed write fails (ENOTDIR on Linux)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const registry = await boot();
    vi.spyOn(fs, 'renameSync').mockImplementation(() => {
      throw new Error('rename failed');
    });
    vi.spyOn(fs, 'rmSync').mockImplementation(() => {
      throw new Error('ENOTDIR: not a directory');
    });
    expect(() => {
      registry.rememberDiagramSource(HASH, ENTRY);
    }).not.toThrow();
    expect(registry.recallDiagramSource(HASH)).toEqual(ENTRY);
  });

  it('never leaves a partial file when a write fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const registry = await boot();
    vi.spyOn(fs, 'renameSync').mockImplementation(() => {
      throw new Error('disk full');
    });
    registry.rememberDiagramSource(HASH, ENTRY);
    expect(fs.readdirSync(path.join(dir, 'sources'))).toEqual([]);
  });

  it('is memory-only without a diagram cache, for the memory TTL', async () => {
    const registry = await boot(false);
    registry.rememberDiagramSource(HASH, ENTRY, 1000);
    expect(registry.recallDiagramSource(HASH, 1000)).toEqual(ENTRY);
    expect(
      registry.recallDiagramSource(HASH, 1000 + registry.MEMORY_TTL_MS),
    ).toBeNull();
    expect(fs.existsSync(path.join(dir, 'sources'))).toBe(false);
  });

  it('treats an unreadable stored source as unknown', async () => {
    const registry = await boot();
    fs.mkdirSync(path.join(dir, 'sources'));
    fs.writeFileSync(sourceFile(), '{"source": 1}');
    expect(registry.recallDiagramSource(HASH)).toBeNull();
    fs.writeFileSync(sourceFile(), '{"source": "x", "contextDir": 5}');
    expect(registry.recallDiagramSource(HASH)).toBeNull();
    fs.writeFileSync(sourceFile(), 'null');
    expect(registry.recallDiagramSource(HASH)).toBeNull();
    fs.writeFileSync(sourceFile(), 'not json');
    expect(registry.recallDiagramSource(HASH)).toBeNull();
  });

  it('sweeps expired stored sources and memory entries, keeping fresh ones', async () => {
    const registry = await boot();
    const fresh = 'c'.repeat(64);
    registry.rememberDiagramSource(HASH, ENTRY, 0);
    registry.rememberDiagramSource(fresh, { source: 'graph LR' }, 0);
    const old = new Date(Date.now() - registry.SOURCE_TTL_MS - 60_000);
    fs.utimesSync(sourceFile(), old, old);

    registry.sweepDiagramSources(Date.now());
    expect(fs.existsSync(sourceFile())).toBe(false);
    expect(registry.recallDiagramSource(HASH)).toBeNull();
    expect(registry.recallDiagramSource(fresh)).toEqual({ source: 'graph LR' });
  });

  it('sweeps hourly once a source is registered, keeping fresh memory entries', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'Date'] });
    try {
      const registry = await boot();
      registry.rememberDiagramSource(HASH, ENTRY);
      const old = new Date(Date.now() - registry.SOURCE_TTL_MS - 60_000);
      fs.utimesSync(sourceFile(), old, old);
      vi.advanceTimersByTime(60 * 60 * 1000);
      expect(fs.existsSync(sourceFile())).toBe(false);
      // A source registered just now survives a sweep.
      registry.rememberDiagramSource('d'.repeat(64), ENTRY);
      registry.sweepDiagramSources(Date.now());
      expect(registry.recallDiagramSource('d'.repeat(64))).toEqual(ENTRY);
    } finally {
      vi.useRealTimers();
    }
  });

  it('sweeps memory only without a diagram cache, or before any source is stored', async () => {
    const memoryOnly = await boot(false);
    memoryOnly.rememberDiagramSource(HASH, ENTRY, 0);
    memoryOnly.sweepDiagramSources(memoryOnly.MEMORY_TTL_MS);
    expect(memoryOnly.recallDiagramSource(HASH, 0)).toBeNull();

    const empty = await boot();
    expect(() => {
      empty.sweepDiagramSources(Date.now());
    }).not.toThrow();
    expect(fs.existsSync(path.join(dir, 'sources'))).toBe(false);
  });

  it('logs and carries on when a source cannot be stored', async () => {
    const error = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    const registry = await boot();
    fs.writeFileSync(path.join(dir, 'sources'), 'a file, not a folder');
    registry.rememberDiagramSource(HASH, ENTRY);
    expect(error).toHaveBeenCalledWith(
      '[diagramRegistry] write failed:',
      expect.any(String),
    );
    // Still served from memory.
    expect(registry.recallDiagramSource(HASH)).toEqual(ENTRY);
  });
});
