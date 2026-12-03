/**
 * Running the local PlantUML jar: one child process per render, in a slot of the shared render pool, under a {@link RenderPolicy}'s security arguments, as an argument list (never a shell string), asynchronously and within a time and output limit. A restricted render runs without the environment variables that could widen it. A failed run carries what the jar wrote and whether Java was missing or a limit hit. Spawns `java`.
 *
 * @packageDocumentation
 */

import { execFile } from 'node:child_process';

import { getConfig } from '../config/index.js';
import { jarSecurityArgs, type RenderPolicy } from './renderPolicy.js';
import { inRenderSlot, RenderWaitTimeout } from './renderPool.js';

/** The Java command when `plantuml.javaPath` is not set. */
export const DEFAULT_JAVA = 'java';

/** How long one jar render may take unless the caller sets a limit. */
export const JAR_TIMEOUT_MS = 60_000;

/** Largest render the jar may write to stdout (`-pipe`). */
const PIPE_MAX_BYTES = 64 * 1024 * 1024;

/**
 * Environment variables a restricted render runs without: `_JAVA_OPTIONS`
 * overrides the command line's `-D` arguments (verified on Java 21); the
 * Java tool options and PlantUML's own file-list and security settings
 * (`plantuml.include.path`, `plantuml.allowlist.*`,
 * `plantuml.security.*`, in either spelling) can't, but have no place in a
 * restricted render. Output settings such as `PLANTUML_LIMIT_SIZE` stay.
 */
const WIDENING_ENV =
  /^(?:_JAVA_OPTIONS|JAVA_TOOL_OPTIONS|JDK_JAVA_OPTIONS|plantuml[._](?:include[._]path|allowlist[._].*|security[._].*))$/i;

/**
 * The environment of a jar run: the server's, less what could widen a
 * restricted render.
 *
 * @param policy - The render policy.
 * @param env - The server's environment.
 * @returns The jar's environment.
 */
export function jarEnv(
  policy: RenderPolicy,
  env: NodeJS.ProcessEnv = process.env,
): NodeJS.ProcessEnv {
  if (policy === 'unrestricted') return env;
  return Object.fromEntries(
    Object.entries(env).filter(([name]) => !WIDENING_ENV.test(name)),
  );
}

/** Options of one jar run. */
export interface JarRunOptions {
  /** Working folder: relative paths in the source resolve here. */
  cwd: string;
  /** The security policy the jar runs under. */
  policy: RenderPolicy;
  /** Text written to its stdin (`-pipe`). */
  input?: string;
  /** Time limit (ms) of the run itself; {@link JAR_TIMEOUT_MS} by default. */
  timeoutMs?: number;
  /** Gives up waiting for a render slot. */
  signal?: AbortSignal;
}

/** A jar run that exited non-zero, timed out or could not start. */
export class JarRunError extends Error {
  /**
   * @param message - What failed.
   * @param stdout - What the jar wrote to stdout (a render may still be there).
   * @param stderr - What it wrote to stderr.
   * @param javaMissing - Java could not be started (not installed, wrong `javaPath`).
   * @param timedOut - The time limit stopped it.
   * @param tooLarge - Its output passed the output limit.
   */
  constructor(
    message: string,
    readonly stdout: Buffer,
    readonly stderr: string,
    readonly javaMissing: boolean,
    readonly timedOut: boolean,
    readonly tooLarge = false,
  ) {
    super(message);
    this.name = 'JarRunError';
  }
}

/**
 * Run the jar with `args` after its security arguments and `-jar`, in a
 * render slot.
 *
 * @param jarPath - The jar.
 * @param args - Its arguments after `-jar <jarPath>`.
 * @param options - Working folder, policy, stdin, time limit, signal.
 * @returns Its stdout.
 * @throws {@link JarRunError} when it exits non-zero, times out, can't start
 *   or gets no render slot in time (`timedOut`, nothing written); any other
 *   error (e.g. a spawn that throws) as it is.
 */
export async function runJar(
  jarPath: string,
  args: string[],
  { signal, ...options }: JarRunOptions,
): Promise<Buffer> {
  try {
    return await inRenderSlot(() => spawnJar(jarPath, args, options), signal);
  } catch (err) {
    // No slot in time (the pool's limit, or the caller gave up): as a run
    // the time limit stopped, before it started. Anything else is thrown.
    const gaveUp =
      err instanceof RenderWaitTimeout ||
      (signal?.aborted === true && err === signal.reason);
    if (!gaveUp) throw err;
    throw new JarRunError(
      (err as Error).message,
      Buffer.alloc(0),
      '',
      false,
      true,
    );
  }
}

/** One jar process; settles when it has exited. */
function spawnJar(
  jarPath: string,
  args: string[],
  {
    cwd,
    policy,
    input,
    timeoutMs = JAR_TIMEOUT_MS,
  }: Omit<JarRunOptions, 'signal'>,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const child = execFile(
      getConfig().plantuml.javaPath ?? DEFAULT_JAVA,
      [...jarSecurityArgs(policy), '-jar', jarPath, ...args],
      {
        cwd,
        timeout: timeoutMs,
        maxBuffer: PIPE_MAX_BYTES,
        encoding: 'buffer',
        windowsHide: true,
        env: jarEnv(policy),
      },
      (err, stdout, stderr) => {
        if (!err) {
          resolve(stdout);
          return;
        }
        const tooLarge = err.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER';
        reject(
          new JarRunError(
            err.message,
            stdout,
            stderr.toString(),
            err.code === 'ENOENT',
            // Killed by Node, and not for its output: the time limit.
            err.killed === true && !tooLarge,
            tooLarge,
          ),
        );
      },
    );
    // A jar that exits before reading its input closes the pipe: not an error.
    child.stdin?.on('error', () => undefined);
    child.stdin?.end(input);
  });
}

/**
 * Log a jar render that ended with an error.
 *
 * @param level - Console level.
 * @param summary - What happened.
 * @param err - The failure, whose stderr is logged too.
 */
export function logJarError(
  level: 'warn' | 'error',
  summary: string,
  err: unknown,
): void {
  console[level](`[PlantUML jar] ${summary}`);
  if (err instanceof JarRunError && err.stderr)
    console[level]('[PlantUML jar] stderr:', err.stderr);
}
