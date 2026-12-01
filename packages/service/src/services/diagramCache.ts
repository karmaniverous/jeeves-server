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
 * No timestamp comparison: if the source changes, the key changes. Files
 * the source reads are not part of the key, so editing one does not
 * refresh a cached render. A PlantUML render under the restricted
 * {@link RenderPolicy} is cached under a key of its own
 * ({@link policyKey}), so a render made under a wider policy is never
 * served to a narrower caller.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import { diagramCacheDir } from '../config/cachePaths.js';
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
 * diagram is registered and served under. Pure.
 *
 * @param type - The engine (`mermaid` or `plantuml`).
 * @param source - The diagram source.
 * @param contextDir - The folder of the file the source came from.
 * @returns The hex SHA-256 key.
 */
export function diagramKey(
  type: string,
  source: string,
  contextDir?: string,
): string {
  const dir = includeDirOf(type, contextDir);
  const keyed = dir === undefined ? source : `${dir}\0${source}`;
  return crypto
    .createHash('sha256')
    .update(`${type}\0${RENDERER_VERSION}\0${keyed}`)
    .digest('hex');
}

/** The key of a render of diagram `key` under the restricted policy. */
const restrictedKey = (key: string): string =>
  crypto.createHash('sha256').update(`${key}\0restricted`).digest('hex');

/**
 * The cache key of a render of diagram `key` under `policy`: the key itself
 * for Mermaid, which reads no files, and for unrestricted PlantUML (as
 * before 3.17); a key of its own for restricted PlantUML. Pure.
 *
 * @param key - The {@link diagramKey}.
 * @param type - The engine.
 * @param policy - The render policy.
 * @returns The key the render is cached under.
 */
export const policyKey = (
  key: string,
  type: string,
  policy: RenderPolicy,
): string =>
  type === 'plantuml' && policy === 'restricted' ? restrictedKey(key) : key;

/**
 * Every key a render of diagram `key` may be cached under, whatever the
 * engine and policy: what clearing the diagram removes. Pure.
 *
 * @param key - The {@link diagramKey}.
 * @returns The keys.
 */
export const policyKeys = (key: string): string[] => [key, restrictedKey(key)];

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
    fs.writeFileSync(file, content);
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
