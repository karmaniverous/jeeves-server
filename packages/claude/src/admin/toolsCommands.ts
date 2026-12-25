/**
 * Reads a shell command for the jeeves-tools commands that can destroy or overwrite something: `destroy`, `restore`, `move`, `fleet init` and `fleet retire`. By its words, as the PR review hooks read commands, so a script that wraps jeeves-tools isn't seen: the question it leads to is a reminder. Pure.
 *
 * @packageDocumentation
 */

import { programName } from '../review/programs.js';
import { commandRuns, type ProgramRun } from '../review/runs.js';

/** The command, however a shell names it (`programName` strips `.exe`). */
const NAMES = ['jeeves-tools', 'jeeves-tools.cmd', 'jeeves-tools.ps1'];

/** Read as programs in their own right after a wrapper's options. */
const READS: ReadonlySet<string> = new Set(NAMES);

/** Programs that run jeeves-tools named among their arguments. */
const RUNNERS = new Set([
  ...['npx', 'npm', 'pnpm', 'pnpx', 'yarn', 'bunx', 'bun', 'node', 'tsx'],
  ...['npx.cmd', 'npm.cmd', 'pnpm.cmd', 'pnpx.cmd', 'yarn.cmd'],
]);

/** jeeves-tools' entry script, run with `node`. */
const SCRIPT = /(?:^|[\\/])jeeves-tools[\\/]index\.js$/;

/** jeeves-tools' global options whose value is the next word. */
const VALUE_OPTIONS = new Set(['--profile', '--region', '--fleet']);

/** The commands asked about, by scope: `instance <targets> <verb>`, `fleet [<fleet>] <verb>`. */
const GUARDED: Readonly<Record<string, ReadonlySet<string>>> = {
  instance: new Set(['destroy', 'restore']),
  fleet: new Set(['init', 'retire']),
};

/**
 * Whether a word names jeeves-tools: the command, its package with or
 * without a version, or its entry script.
 *
 * @param word - The word.
 * @returns Whether it does.
 */
const namesTools = (word: string): boolean =>
  READS.has(programName(word).replace(/(?<=.)@.*$/, '')) || SCRIPT.test(word);

/**
 * The arguments a program gives jeeves-tools.
 *
 * @param run - The program.
 * @returns The arguments, or `null` when it doesn't run jeeves-tools.
 */
const toolsArgs = ({ name, args }: ProgramRun): string[] | null => {
  if (READS.has(name)) return args;
  if (!RUNNERS.has(name)) return null;
  let at = args.findIndex(namesTools);
  if (at === -1) return null;
  // `npx -p @karmaniverous/jeeves-tools jeeves-tools …` names it twice.
  while (at < args.length && namesTools(args[at])) at += 1;
  return args.slice(at);
};

/**
 * The guarded command jeeves-tools' arguments give.
 *
 * @param args - The arguments.
 * @returns It (`destroy`, `fleet init`), or `null`: another command, or help.
 */
const guardedCommand = (args: string[]): string | null => {
  if (args.some((word) => word === '--help' || word === '-h')) return null;
  const words = args.filter(
    (word, at) =>
      !word.startsWith('-') && !(at > 0 && VALUE_OPTIONS.has(args[at - 1])),
  );
  const [scope, second] = words;
  if (scope === 'move') return 'move';
  // `instance help destroy` prints help.
  if (second === 'help') return null;
  if (scope === 'instance' && GUARDED.instance.has(words[2])) return words[2];
  if (scope !== 'fleet') return null;
  const verb = [second, words[2]].find((word) => GUARDED.fleet.has(word));
  return verb === undefined ? null : `fleet ${verb}`;
};

/**
 * The guarded jeeves-tools commands in a shell command.
 *
 * @param command - The command, as Claude sent it.
 * @param powershell - It is a PowerShell command.
 * @returns Each one once, in order; a part that can't be read gives none.
 */
export const guardedCommands = (
  command: string,
  powershell: boolean,
): string[] => {
  // The usual command names nothing of jeeves-tools: don't read it.
  if (!/jeeves-tools/i.test(command)) return [];
  const found = commandRuns(command, powershell, READS).flatMap((run) => {
    const args = run === null ? null : toolsArgs(run);
    return (args === null ? null : guardedCommand(args)) ?? [];
  });
  return [...new Set(found)];
};
