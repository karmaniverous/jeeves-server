/**
 * The programs a shell command runs, each with its arguments: those of every simple command in it, and of the commands that a shell, PowerShell, `cmd` or `eval` runs from its arguments, however they nest. Pure.
 *
 * @packageDocumentation
 */

import { innerCommand, isPowershell, program, runsInput } from './programs.js';
import { readCommands } from './words.js';

/** A program and its arguments. */
export interface ProgramRun {
  /** The program's name: its base name, without `.exe`, lowercase. */
  name: string;
  /** Its arguments. */
  args: string[];
}

/** What a caller reads beyond what the PR review hooks need. */
export interface RunsOptions {
  /** Further programs, for {@link program}. */
  reads?: ReadonlySet<string>;
  /** Read a heredoc fed to a shell as the commands it runs. */
  heredocs?: boolean;
}

/** How deep shells and `eval`s may nest before a command can't be read. */
const MAX_DEPTH = 16;

/**
 * What one simple command runs.
 *
 * @param words - Its words.
 * @param powershell - It is PowerShell.
 * @param options - What else to read.
 * @param depth - How many shells and `eval`s it is inside.
 * @returns The programs; `null` for a part that can't be read.
 */
export const programRuns = (
  words: string[],
  powershell: boolean,
  options: RunsOptions = {},
  depth = 0,
): (ProgramRun | null)[] => {
  const run = program(words, options.reads);
  const inner = innerCommand(run.name, run.args, powershell);
  return inner === null
    ? [run]
    : commandRuns(inner.command, inner.powershell, options, depth + 1);
};

/**
 * What a whole command runs.
 *
 * @param command - The command, as Claude sent it.
 * @param powershell - It is a PowerShell command.
 * @param options - What else to read.
 * @param depth - How many shells and `eval`s it is inside.
 * @returns The programs, in order; `null` for a part nested more than
 *   `MAX_DEPTH` shells deep, or whose reading throws.
 */
export function commandRuns(
  command: string,
  powershell: boolean,
  options: RunsOptions = {},
  depth = 0,
): (ProgramRun | null)[] {
  if (depth > MAX_DEPTH) return [null];
  try {
    const { commands, bodies } = readCommands(command, powershell);
    return commands.flatMap(({ words, start }) => {
      const runs = programRuns(words, powershell, options, depth);
      if (options.heredocs !== true) return runs;
      const { name, args } = program(words, options.reads);
      // With a command among its arguments, a shell reads no other; `-` is
      // PowerShell's word for its input.
      const given = innerCommand(name, args, powershell)?.command ?? '-';
      if (!runsInput(name) || given !== '-') return runs;
      const fed = bodies.filter(({ owner }) => owner === start);
      return [
        ...runs,
        ...fed.flatMap((body) =>
          commandRuns(
            command.slice(body.start, body.end),
            isPowershell(name),
            options,
            depth + 1,
          ),
        ),
      ];
    });
  } catch {
    return [null];
  }
}
