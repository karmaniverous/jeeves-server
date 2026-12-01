/**
 * Running the local PlantUML jar: one child process per render, under a {@link RenderPolicy}'s security arguments, as an argument list (never a shell string), asynchronously and within a time limit. A failed run carries what the jar wrote and whether Java was missing or the limit hit. Spawns `java`.
 *
 * @packageDocumentation
 */

import { execFile } from 'node:child_process';

import { getConfig } from '../config/index.js';
import { jarSecurityArgs, type RenderPolicy } from './renderPolicy.js';

/** How long one jar render may take unless the caller sets a limit. */
export const JAR_TIMEOUT_MS = 60_000;

/** Largest render the jar may write to stdout (`-pipe`). */
const PIPE_MAX_BYTES = 64 * 1024 * 1024;

/** Options of one jar run. */
export interface JarRunOptions {
  /** Working folder: relative paths in the source resolve here. */
  cwd: string;
  /** The security policy the jar runs under. */
  policy: RenderPolicy;
  /** Text written to its stdin (`-pipe`). */
  input?: string;
  /** Time limit (ms); {@link JAR_TIMEOUT_MS} by default. */
  timeoutMs?: number;
}

/** A jar run that exited non-zero, timed out or could not start. */
export class JarRunError extends Error {
  /**
   * @param message - What failed.
   * @param stdout - What the jar wrote to stdout (a render may still be there).
   * @param stderr - What it wrote to stderr.
   * @param javaMissing - Java could not be started (not installed, wrong `javaPath`).
   * @param timedOut - The time limit stopped it.
   */
  constructor(
    message: string,
    readonly stdout: Buffer,
    readonly stderr: string,
    readonly javaMissing: boolean,
    readonly timedOut: boolean,
  ) {
    super(message);
    this.name = 'JarRunError';
  }
}

/**
 * Run the jar with `args` after its security arguments and `-jar`.
 *
 * @param jarPath - The jar.
 * @param args - Its arguments after `-jar <jarPath>`.
 * @param options - Working folder, policy, stdin, time limit.
 * @returns Its stdout.
 * @throws {@link JarRunError} when it exits non-zero, times out or can't start.
 */
export function runJar(
  jarPath: string,
  args: string[],
  { cwd, policy, input, timeoutMs = JAR_TIMEOUT_MS }: JarRunOptions,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const child = execFile(
      getConfig().plantuml.javaPath ?? 'java',
      [...jarSecurityArgs(policy), '-jar', jarPath, ...args],
      {
        cwd,
        timeout: timeoutMs,
        maxBuffer: PIPE_MAX_BYTES,
        encoding: 'buffer',
        windowsHide: true,
      },
      (err, stdout, stderr) => {
        if (!err) {
          resolve(stdout);
          return;
        }
        reject(
          new JarRunError(
            err.message,
            stdout,
            stderr.toString(),
            err.code === 'ENOENT',
            // Killed by Node: the time limit (or the output limit).
            err.killed === true,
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
