/**
 * PlantUML rendering with fallback pipeline:
 * 1. Local Java jar (if configured): supports `!include` directives,
 *    resolved against the source file's folder, or for source text (an
 *    embedded diagram) against the folder of the document it came from
 *    (#287)
 * 2. Configured PlantUML servers (in order)
 *
 * Which formats each path produces is in `exportFormats.ts`.
 */

import { execFileSync, type ExecFileSyncOptions } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import plantumlEncoder from 'plantuml-encoder';

import { getConfig } from '../config/index.js';

/** How long one jar render may take. */
const JAR_TIMEOUT_MS = 60_000;

/** Largest render the jar may write to stdout (`-pipe`). */
const PIPE_MAX_BYTES = 64 * 1024 * 1024;

/** The jar's `stderr`, when a failed child process carries one. */
function stderrOf(err: unknown): string | null {
  return err && typeof err === 'object' && 'stderr' in err
    ? String(err.stderr)
    : null;
}

/** Log a jar render that ended with an error. */
function logJarError(level: 'warn' | 'error', summary: string, err: unknown) {
  console[level](`[PlantUML jar] ${summary}`);
  const stderr = stderrOf(err);
  if (stderr) console[level]('[PlantUML jar] stderr:', stderr);
}

/**
 * Run the PlantUML jar with `args`: as an argument list, never a shell
 * string (a file name can hold `$(...)` or `"`), within the timeout. The
 * UNSECURE profile allows remote `!include` (e.g. AWS PuML from GitHub).
 *
 * @param jarPath - The jar.
 * @param args - Its arguments after `-jar <jarPath>`.
 * @param options - Working folder, stdin, output limit.
 * @returns Its stdout.
 * @throws When it exits non-zero or times out (`stdout` on the error).
 */
function runJar(
  jarPath: string,
  args: string[],
  options: Pick<ExecFileSyncOptions, 'cwd' | 'input' | 'maxBuffer'>,
): Buffer {
  return execFileSync(
    getConfig().plantuml.javaPath ?? 'java',
    ['-DPLANTUML_SECURITY_PROFILE=UNSECURE', '-jar', jarPath, ...args],
    { ...options, timeout: JAR_TIMEOUT_MS, stdio: 'pipe' },
  );
}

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
function renderViaJar(filePath: string, format: string): Buffer | null {
  const { plantuml } = getConfig();
  if (!plantuml.jarPath) return null;

  const dir = path.dirname(filePath);
  const ext = path.extname(filePath);
  const base = path.basename(filePath, ext);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'puml-'));
  const outFile = path.join(tmpDir, `${base}.${format}`);

  try {
    runJar(plantuml.jarPath, [`-t${format}`, '-o', tmpDir, filePath], {
      cwd: dir,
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
 * Try rendering source text via the local PlantUML jar (`-pipe`: source on
 * stdin, render on stdout), with `cwd` as working directory, so relative
 * `!include` resolves there (#287). Returns the output, or null on failure.
 */
function renderSourceViaJar(
  source: string,
  format: string,
  cwd: string,
): Buffer | null {
  const { plantuml } = getConfig();
  if (!plantuml.jarPath) return null;

  try {
    const out = runJar(plantuml.jarPath, ['-pipe', `-t${format}`], {
      input: source,
      cwd,
      maxBuffer: PIPE_MAX_BYTES,
    });
    return out.length > 0 ? out : null;
  } catch (err) {
    // As for files: a render with errors still writes its output.
    const out = (err as { stdout?: Buffer }).stdout;
    if (out && out.length > 0) {
      logJarError('warn', 'render completed with warnings', err);
      return out;
    }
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
 * Returns \{ buffer, method \} or null if all methods fail.
 */
export async function renderPlantUml(
  filePath: string,
  format: string = 'svg',
): Promise<{ buffer: Buffer; method: string } | null> {
  // 1. Try local jar (supports includes)
  const jarResult = renderViaJar(filePath, format);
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
 * @returns The SVG, or null if every renderer failed.
 */
export async function renderPlantUmlFromSource(
  source: string,
  contextDir?: string,
): Promise<string | null> {
  const cwd =
    contextDir && fs.existsSync(contextDir) ? contextDir : os.tmpdir();
  const jarResult = renderSourceViaJar(source, 'svg', cwd);
  const buffer = jarResult ?? (await renderViaServers(source, 'svg'))?.buffer;
  return buffer ? buffer.toString('utf8') : null;
}

/**
 * Render PlantUML to SVG string (convenience for file API).
 */
export async function renderPlantUmlSvg(
  filePath: string,
): Promise<string | null> {
  const result = await renderPlantUml(filePath, 'svg');
  if (!result) return null;
  return result.buffer.toString('utf8');
}

/**
 * Render PlantUML to buffer for export.
 */
export async function renderPlantUmlToBuffer(
  filePath: string,
  format: string,
): Promise<Buffer | null> {
  const result = await renderPlantUml(filePath, format);
  return result?.buffer ?? null;
}
