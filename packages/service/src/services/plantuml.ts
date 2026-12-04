/**
 * PlantUML rendering with fallback pipeline:
 * 1. Local Java jar (if configured): supports `!include` directives,
 *    resolved against the source file's folder, or for source text (an
 *    embedded diagram) against the folder of the document it came from
 *    (#287), as the caller's {@link RenderPolicy} allows
 * 2. Configured PlantUML servers (in order), which can't read the host's
 *    files
 *
 * `renderDiagram` uses the jar alone ({@link renderPlantUmlLocally}).
 * Which formats each path produces is in `exportFormats.ts`.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import plantumlEncoder from 'plantuml-encoder';

import { getConfig } from '../config/index.js';
import {
  JarRunError,
  logJarError,
  plantUmlMessageOf,
  runJar,
} from './plantumlJar.js';
import type { RenderPolicy } from './renderPolicy.js';

/** A jar output file's bytes, or null when it is missing or empty. */
function nonEmptyOutput(outFile: string): Buffer | null {
  if (!fs.existsSync(outFile)) return null;
  const buffer = fs.readFileSync(outFile);
  return buffer.length > 0 ? buffer : null;
}

/**
 * Try rendering a file via local PlantUML jar, with the file's folder as
 * working directory. Output goes to a temp directory to avoid writing in
 * the source tree. Returns the output buffer, or null on failure.
 */
async function renderViaJar(
  filePath: string,
  format: string,
  policy: RenderPolicy,
): Promise<Buffer | null> {
  const { plantuml } = getConfig();
  if (!plantuml.jarPath) return null;

  const ext = path.extname(filePath);
  const base = path.basename(filePath, ext);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'puml-'));
  const outFile = path.join(tmpDir, `${base}.${format}`);

  try {
    await runJar(plantuml.jarPath, [`-t${format}`, '-o', tmpDir, filePath], {
      cwd: path.dirname(filePath),
      policy,
    });
    // An empty file is a failed render (the stock jar writes one for -tpdf
    // and exits 0, #328), never a result.
    const output = nonEmptyOutput(outFile);
    if (!output) logJarError('error', 'render wrote no output', undefined);
    return output;
  } catch (err) {
    // PlantUML may produce output even on non-zero exit (e.g. partial render with warnings).
    // Check for output before giving up.
    const output = nonEmptyOutput(outFile);
    if (output) {
      logJarError('warn', 'render completed with warnings', err);
      return output;
    }
    logJarError('error', `render failed: ${(err as Error).message}`, err);
    return null;
  } finally {
    // Clean up temp dir
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }
}

/**
 * The jar refused a source (an include it may not read, a syntax error)
 * and wrote PlantUML's error image instead of the diagram.
 */
export class PlantUmlRefused extends Error {
  /** @param message - PlantUML's message. */
  constructor(message: string) {
    super(message);
    this.name = 'PlantUmlRefused';
  }
}

/**
 * Render source text with the jar (`-pipe`: source on stdin, render on
 * stdout) in `cwd`, so relative `!include` resolves there (#287). A render
 * with errors still writes its output (PlantUML's error image), which is
 * kept unless `refuseErrors` is set.
 *
 * @returns The render, or null when the jar wrote nothing.
 * @throws {@link JarRunError} when it wrote nothing and failed;
 *   {@link PlantUmlRefused} when it refused the source and `refuseErrors`
 *   is set.
 */
async function pipeViaJar(
  jarPath: string,
  source: string,
  format: string,
  {
    refuseErrors = false,
    ...options
  }: {
    cwd: string;
    policy: RenderPolicy;
    timeoutMs?: number;
    signal?: AbortSignal;
    refuseErrors?: boolean;
  },
): Promise<Buffer | null> {
  try {
    const out = await runJar(jarPath, ['-pipe', `-t${format}`], {
      ...options,
      input: source,
    });
    return out.length > 0 ? out : null;
  } catch (err) {
    // An error image, never output a limit cut short.
    if (
      err instanceof JarRunError &&
      err.stdout.length > 0 &&
      !err.timedOut &&
      !err.tooLarge
    ) {
      if (refuseErrors) {
        // PlantUML's own report of a source it refused; anything else (a
        // JVM killed part-way) is a failed run.
        const message = plantUmlMessageOf(err.stderr);
        if (message === null) throw err;
        throw new PlantUmlRefused(message);
      }
      logJarError('warn', 'render completed with warnings', err);
      return err.stdout;
    }
    throw err;
  }
}

/**
 * Try rendering source text via the local PlantUML jar in `cwd`. Returns
 * the output, or null on failure.
 */
async function renderSourceViaJar(
  source: string,
  format: string,
  cwd: string,
  policy: RenderPolicy,
): Promise<Buffer | null> {
  const { plantuml } = getConfig();
  if (!plantuml.jarPath) return null;
  try {
    return await pipeViaJar(plantuml.jarPath, source, format, { cwd, policy });
  } catch (err) {
    logJarError('error', `render failed: ${(err as Error).message}`, err);
    return null;
  }
}

/**
 * Try rendering via a PlantUML server endpoint.
 * Returns the output buffer, or null on failure.
 */
async function renderViaServer(
  source: string,
  format: string,
  serverUrl: string,
): Promise<Buffer | null> {
  try {
    const encoded = plantumlEncoder.encode(source);
    const url = `${serverUrl.replace(/\/+$/, '')}/${format}/${encoded}`;
    const resp = await fetch(url, { signal: AbortSignal.timeout(15_000) });
    if (!resp.ok) return null;
    return Buffer.from(await resp.arrayBuffer());
  } catch {
    return null;
  }
}

/**
 * Try the configured PlantUML servers in order.
 * Returns the first render and the server that produced it, or null.
 */
async function renderViaServers(
  source: string,
  format: string,
): Promise<{ buffer: Buffer; method: string } | null> {
  for (const server of getConfig().plantuml.servers) {
    const buffer = await renderViaServer(source, format, server);
    if (buffer) return { buffer, method: server };
  }
  return null;
}

/**
 * Render a PlantUML file with the full fallback pipeline.
 *
 * @param filePath - The diagram file.
 * @param format - Output format.
 * @param policy - What the jar may read.
 * @returns \{ buffer, method \} or null if all methods fail.
 */
export async function renderPlantUml(
  filePath: string,
  format: string,
  policy: RenderPolicy,
): Promise<{ buffer: Buffer; method: string } | null> {
  // 1. Try local jar (supports includes)
  const jarResult = await renderViaJar(filePath, format, policy);
  if (jarResult) return { buffer: jarResult, method: 'jar' };

  // 2. Try configured servers in order
  return renderViaServers(fs.readFileSync(filePath, 'utf8'), format);
}

/**
 * Render PlantUML source text (an embedded diagram) to SVG with the full
 * pipeline. The jar runs in `contextDir`, the folder of the document the
 * source came from, so relative `!include` resolves there (#287); without
 * one (or when it no longer exists), in the OS temp dir.
 *
 * @param source - The diagram source.
 * @param contextDir - The folder relative paths resolve against.
 * @param policy - What the jar may read.
 * @returns The SVG, or null if every renderer failed.
 */
export async function renderPlantUmlFromSource(
  source: string,
  contextDir: string | undefined,
  policy: RenderPolicy,
): Promise<string | null> {
  const cwd =
    contextDir && fs.existsSync(contextDir) ? contextDir : os.tmpdir();
  const jarResult = await renderSourceViaJar(source, 'svg', cwd, policy);
  const buffer = jarResult ?? (await renderViaServers(source, 'svg'))?.buffer;
  return buffer ? buffer.toString('utf8') : null;
}

/**
 * Render source text with the local jar alone, never a server (Decision
 * 52), under `policy`, in the OS temp dir.
 *
 * @param jarPath - The jar.
 * @param source - The diagram source.
 * @param format - `svg` or `png`.
 * @param options - Policy, time limit, and the signal that gives up waiting
 *   for a render slot.
 * @returns The render, or null when the jar wrote nothing.
 * @throws {@link JarRunError} when it wrote nothing and failed (Java
 *   missing, time limit, no render slot in time, crash);
 *   {@link PlantUmlRefused} when the jar refused the source (its error
 *   image is not a render: T30, #351 finding 25); any other error (e.g. a
 *   spawn that throws) as it is.
 */
export function renderPlantUmlLocally(
  jarPath: string,
  source: string,
  format: string,
  options: { policy: RenderPolicy; timeoutMs: number; signal?: AbortSignal },
): Promise<Buffer | null> {
  return pipeViaJar(jarPath, source, format, {
    cwd: os.tmpdir(),
    ...options,
    refuseErrors: true,
  });
}

/**
 * Render PlantUML to SVG string (convenience for file API).
 */
export async function renderPlantUmlSvg(
  filePath: string,
  policy: RenderPolicy,
): Promise<string | null> {
  const result = await renderPlantUml(filePath, 'svg', policy);
  if (!result) return null;
  return result.buffer.toString('utf8');
}

/**
 * Render PlantUML to buffer for export.
 */
export async function renderPlantUmlToBuffer(
  filePath: string,
  format: string,
  policy: RenderPolicy,
): Promise<Buffer | null> {
  const result = await renderPlantUml(filePath, format, policy);
  return result?.buffer ?? null;
}
