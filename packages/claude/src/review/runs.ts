/**
 * The programs a shell command runs, each with its arguments: those of every simple command in it, and of the commands that a shell, PowerShell, `cmd` or `eval` runs from its arguments, however they nest. Pure.
 *
 * @packageDocumentation
 */

import { innerCommand, program } from './programs.js';
import { readCommands } from './words.js';

/** A program and its arguments. */
export interface ProgramRun {
  /** The program's name: its base name, without `.exe`, lowercase. */
  name: string;
  /** Its arguments. */
  args: string[];
}

/** How deep shells and `eval`s may nest before a command can't be read. */
const MAX_DEPTH = 16;

/**
 * What one simple command runs.
 *
 * @param words - Its words.
 * @param powershell - It is PowerShell.
 * @param reads - Further programs the caller reads, for {@link program}.
 * @param depth - How many shells and `eval`s it is inside.
 * @returns The programs; `null` for a part that can't be read.
 */
export const programRuns = (
  words: string[],
  powershell: boolean,
  reads?: ReadonlySet<string>,
  depth = 0,
): (ProgramRun | null)[] => {
  const run = program(words, reads);
  const inner = innerCommand(run.name, run.args, powershell);
  return inner === null
    ? [run]
    : commandRuns(inner.command, inner.powershell, reads, depth + 1);
};

/**
 * What a whole command runs.
 *
 * @param command - The command, as Claude sent it.
 * @param powershell - It is a PowerShell command.
 * @param reads - Further programs the caller reads, for {@link program}.
 * @param depth - How many shells and `eval`s it is inside.
 * @returns The programs, in order; `null` for a part nested more than
 *   `MAX_DEPTH` shells deep, or whose reading throws.
 */
export function commandRuns(
  command: string,
  powershell: boolean,
  reads?: ReadonlySet<string>,
  depth = 0,
): (ProgramRun | null)[] {
  if (depth > MAX_DEPTH) return [null];
  try {
    return readCommands(command, powershell).commands.flatMap(({ words }) =>
      programRuns(words, powershell, reads, depth),
    );
  } catch {
    return [null];
  }
}
