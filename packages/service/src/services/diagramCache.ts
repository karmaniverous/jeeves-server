/**
 * Content-addressed diagram render cache.
 *
 * Every render is stored under its {@link diagramKey}: the SHA-256 of the
 * engine and source, plus, for PlantUML from a file, the folder the jar
 * runs in (#287), and the renderer version (Decision 54: renders cached
 * before the content-safety changes are never served). PlantUML can read files by relative path in many ways
 * (`!include`, `!import`, `%load_json`, `<img:…>`, `!theme … from`,
 * sprites), so the same source in two folders never shares a render.
 * Cached artifacts are files named `<key>.<format>` in a single directory.
 * An entry is written through the server's write path (`util/replaceFile.ts`),
 * so a write cut short never leaves part of a render under a key.
 * No timestamp comparison: if the source changes, the key changes. Files
 * the source reads are not part of the key, so editing one does not
 * refresh a cached render. A PlantUML key also names the
 * {@link RenderPolicy} it renders under, so a render made under a wider
 * policy is never served to a narrower caller, and is keyed with the
 * server's diagram hash key (`diagramHashKey.ts`), so it can't be computed
 * from the source.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import { diagramCacheDir } from '../config/cachePaths.js';
import { replaceFileSync } from '../util/replaceFile.js';
import { diagramHashKey, loadDiagramHashKey } from './diagramHashKey.js';
import { RENDERER_VERSION } from './rendererVersion.js';
import type { RenderPolicy } from './renderPolicy.js';

let cacheDir: string | null = null;

/**
 * Initialize the cache directory. Call once at startup.
 * Defaults to `.diagram-cache` in the current working directory.
 */
export function initDiagramCache(dir?: string): void {
  cacheDir = diagramCacheDir(dir);
  fs.mkdirSync(cacheDir, { recursive: true });
  loadDiagramHashKey(cacheDir);
}

/**
 * Get the cache directory path (for diagnostics / health endpoint).
 */
export function getDiagramCacheDir(): string | null {
  return cacheDir;
}

/**
 * The folder a diagram renders in, which its render depends on:
 * `contextDir` (resolved) for PlantUML, which reads files relative to it;
 * none for Mermaid, which reads no files. Pure.
 *
 * @param type - The engine (`mermaid` or `plantuml`).
 * @param contextDir - The folder of the file the source came from.
 * @returns The folder, or `undefined` when the render can't depend on one.
 */
export function includeDirOf(
  type: string,
  contextDir?: string,
): string | undefined {
  return type === 'plantuml' && contextDir
    ? path.resolve(contextDir)
    : undefined;
}

/**
 * The cache key of a diagram render, which is also the hash an embedded
 * diagram is registered and served under. Mermaid, which reads no files:
 * the SHA-256 of engine, renderer version and source, as before 3.17.
 * PlantUML: an HMAC under the server's diagram hash key of those, the
 * folder it renders in and the render policy.
 *
 * @param type - The engine (`mermaid` or `plantuml`).
 * @param source - The diagram source.
 * @param contextDir - The folder of the file the source came from.
 * @param policy - The render policy (PlantUML only).
 * @returns The hex key.
 */
export function diagramKey(
  type: string,
  source: string,
  contextDir: string | undefined,
  policy: RenderPolicy,
): string {
  if (type !== 'plantuml')
    return crypto
      .createHash('sha256')
      .update(`${type}\0${RENDERER_VERSION}\0${source}`)
      .digest('hex');
  const dir = includeDirOf(type, contextDir) ?? '';
  return crypto
    .createHmac('sha256', diagramHashKey())
    .update(`${type}\0${RENDERER_VERSION}\0${policy}\0${dir}\0${source}`)
    .digest('hex');
}

/**
 * Every key a diagram's renders may be cached under, whatever the policy:
 * what clearing a diagram file removes.
 *
 * @param type - The engine.
 * @param source - The diagram source.
 * @param contextDir - The folder of the file the source came from.
 * @returns The keys, without duplicates.
 */
export const diagramKeys = (
  type: string,
  source: string,
  contextDir: string | undefined,
): string[] => [
  ...new Set(
    (['unrestricted', 'restricted'] as const).map((policy) =>
      diagramKey(type, source, contextDir, policy),
    ),
  ),
];

/** The cache file of a key and format, or `null` before initialisation. */
function cacheFile(key: string, format: string): string | null {
  return cacheDir ? path.join(cacheDir, `${key}.${format}`) : null;
}

/**
 * Look up a cached diagram as a Buffer.
 *
 * @param key - The {@link diagramKey}.
 * @param format - Output format extension (e.g. 'svg', 'png', 'pdf').
 * @returns The bytes, or `null` on a miss. An empty entry is a miss: no
 *   render is empty, and one cached by an earlier version (#328) is
 *   rendered again rather than served.
 */
export function getCachedDiagramBuffer(
  key: string,
  format: string,
): Buffer | null {
  const file = cacheFile(key, format);
  if (!file) return null;
  try {
    const buffer = fs.readFileSync(file);
    return buffer.length > 0 ? buffer : null;
  } catch {
    return null;
  }
}

/**
 * Store a rendered diagram in the cache.
 *
 * @param key - The {@link diagramKey}.
 * @param content - The rendered bytes or text.
 * @param format - Output format extension (e.g. 'svg', 'png', 'pdf').
 */
export function cacheDiagramBuffer(
  key: string,
  content: Buffer | string,
  format: string,
): void {
  const file = cacheFile(key, format);
  // Nothing empty is ever cached (#328).
  if (!file || content.length === 0) return;
  try {
    replaceFileSync(file, content);
  } catch (err) {
    console.error('[diagramCache] write failed:', (err as Error).message);
  }
}

/**
 * Get a cached diagram as text, or render it and cache the result.
 *
 * @param key - The {@link diagramKey}.
 * @param renderFn - Renders on a miss (`null` when it fails).
 * @param format - Output format extension. Defaults to 'svg'.
 * @returns The text, or `null` when the render failed.
 */
export async function getOrRenderDiagram(
  key: string,
  renderFn: () => string | null | Promise<string | null>,
  format: string = 'svg',
): Promise<string | null> {
  const cached = getCachedDiagramBuffer(key, format);
  if (cached) return cached.toString('utf8');

  const result = await renderFn();
  if (result) cacheDiagramBuffer(key, result, format);
  return result;
}
