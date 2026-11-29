/**
 * The embedded-diagram source registry: which source (and include folder)
 * each `/api/diagram/:type/:hash` hash renders. Rendering a document
 * registers its diagrams; the diagram route looks them up later, possibly
 * after a restart (#294). Entries live in memory for
 * {@link MEMORY_TTL_MS} and on disk, under the diagram cache's `sources/`
 * folder, for {@link SOURCE_TTL_MS} after the document was last rendered;
 * an hourly sweep removes expired ones. Without a diagram cache directory
 * the registry is memory-only.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';
import path from 'node:path';

import { getDiagramCacheDir } from './diagramCache.js';

/** A registered diagram: its source and the folder its includes resolve in. */
export interface DiagramSource {
  /** The diagram source. */
  source: string;
  /** Folder relative paths resolve against (PlantUML that reads files). */
  contextDir?: string;
}

/** True when a parsed stored entry has the {@link DiagramSource} shape. */
function isDiagramSource(value: unknown): value is DiagramSource {
  if (typeof value !== 'object' || value === null) return false;
  const { source, contextDir } = value as Record<string, unknown>;
  return (
    typeof source === 'string' &&
    (contextDir === undefined || typeof contextDir === 'string')
  );
}

/** How long an entry stays in memory after it was stored or loaded. */
export const MEMORY_TTL_MS = 10 * 60 * 1000;

/** How long a stored source lasts after its document was last rendered. */
export const SOURCE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/** How often expired entries are removed. */
const SWEEP_INTERVAL_MS = 60 * 60 * 1000;

/** Memory entries, by hash, with the time they were stored or loaded. */
const memory = new Map<string, { entry: DiagramSource; at: number }>();

let sweepTimer: ReturnType<typeof setInterval> | null = null;

/** The folder stored sources live in, or null without a diagram cache. */
function sourcesDir(): string | null {
  const dir = getDiagramCacheDir();
  return dir ? path.join(dir, 'sources') : null;
}

/** Store an entry on disk; a fresh write also restarts its TTL. */
function persist(hash: string, entry: DiagramSource): void {
  const dir = sourcesDir();
  if (!dir) return;
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `${hash}.json`), JSON.stringify(entry));
  } catch (err) {
    console.error('[diagramRegistry] write failed:', (err as Error).message);
  }
}

/** A stored entry younger than {@link SOURCE_TTL_MS}, or null. */
function loadStored(hash: string, now: number): DiagramSource | null {
  const dir = sourcesDir();
  if (!dir) return null;
  const file = path.join(dir, `${hash}.json`);
  try {
    if (now - fs.statSync(file).mtimeMs > SOURCE_TTL_MS) return null;
    const parsed: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
    return isDiagramSource(parsed)
      ? { source: parsed.source, contextDir: parsed.contextDir }
      : null;
  } catch {
    return null;
  }
}

/** Start the hourly sweep (once; it never keeps the process alive). */
function startSweep(): void {
  if (sweepTimer) return;
  sweepTimer = setInterval(() => {
    sweepDiagramSources(Date.now());
  }, SWEEP_INTERVAL_MS);
  sweepTimer.unref();
}

/**
 * Register a diagram's source under its hash. Within
 * {@link MEMORY_TTL_MS} of the last store, registering again does
 * nothing, so a document rendered often writes each source at most that
 * often.
 *
 * @param hash - The diagram's hash (its `diagramKey`).
 * @param entry - Its source and include folder.
 * @param now - The current time (ms).
 */
export function rememberDiagramSource(
  hash: string,
  entry: DiagramSource,
  now = Date.now(),
): void {
  const known = memory.get(hash);
  if (known && now - known.at < MEMORY_TTL_MS) return;
  memory.set(hash, { entry, at: now });
  persist(hash, entry);
  startSweep();
}

/**
 * Look up a registered diagram source: from memory, else from disk (so it
 * survives a restart) while younger than {@link SOURCE_TTL_MS}.
 *
 * @param hash - The diagram's hash.
 * @param now - The current time (ms).
 * @returns The source, or null when unknown or expired.
 */
export function recallDiagramSource(
  hash: string,
  now = Date.now(),
): DiagramSource | null {
  const known = memory.get(hash);
  if (known && now - known.at < MEMORY_TTL_MS) return known.entry;
  const stored = loadStored(hash, now);
  if (stored) memory.set(hash, { entry: stored, at: now });
  else memory.delete(hash);
  return stored;
}

/**
 * Remove expired entries: memory entries older than {@link MEMORY_TTL_MS},
 * stored sources older than {@link SOURCE_TTL_MS}.
 *
 * @param now - The current time (ms).
 */
export function sweepDiagramSources(now: number): void {
  for (const [hash, { at }] of memory) {
    if (now - at >= MEMORY_TTL_MS) memory.delete(hash);
  }
  const dir = sourcesDir();
  if (!dir) return;
  let names: string[];
  try {
    names = fs.readdirSync(dir);
  } catch {
    return;
  }
  for (const name of names) {
    const file = path.join(dir, name);
    try {
      if (now - fs.statSync(file).mtimeMs > SOURCE_TTL_MS) fs.unlinkSync(file);
    } catch {
      // Gone already, or unreadable: the next sweep tries again.
    }
  }
}
