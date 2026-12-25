/**
 * Reads a shell command for the jeeves-tools commands that can destroy or overwrite something: `destroy`, `restore`, `move`, `fleet init` and `fleet retire`. By its words, as the PR review hooks read commands, so a script that runs jeeves-tools, a command piped into a shell, or a launcher it doesn't know isn't seen: the question it leads to is a reminder. Pure.
 *
 * @packageDocumentation
 */

import { programName } from '../review/programs.js';
import { commandRuns, type ProgramRun } from '../review/runs.js';

/** The command, however a shell names it (`programName` strips `.exe`). */
const NAMES = ['jeeves-tools', 'jeeves-tools.cmd', 'jeeves-tools.ps1'];

/** Read as programs in their own right after a wrapper's options. */
const READS: ReadonlySet<string> = new Set(NAMES);

/** Programs that run a program named among their arguments. */
const RUNNERS = new Set(['npx', 'pnpx', 'bunx', 'node', 'tsx']);

/** Package managers, which run one after `exec`, `x` or `dlx`, or named first. */
const MANAGERS = new Set(['npm', 'pnpm', 'yarn', 'bun']);

/** The package managers' verbs that run a program. */
const RUN_VERBS = new Set(['exec', 'x', 'dlx']);

/** The option of `npx` and `npm exec` whose value is a command line. */
const CALL_OPTION = /^(?:-c|--call)(?:=|$)/;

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
 * Where the arguments of a program that runs others name jeeves-tools.
 *
 * @param name - The program's name, without `.cmd`.
 * @param args - Its arguments.
 * @returns The position, or -1.
 */
const toolsAt = (name: string, args: string[]): number => {
  const at = args.findIndex(namesTools);
  if (RUNNERS.has(name)) return at;
  const before = args.slice(0, at).filter((word) => !word.startsWith('-'));
  const runs =
    before.length === 0 || before.some((word) => RUN_VERBS.has(word));
  return MANAGERS.has(name) && runs ? at : -1;
};

/**
 * The arguments a program gives jeeves-tools.
 *
 * @param run - The program.
 * @returns The arguments, or `null` when it doesn't run jeeves-tools.
 */
const toolsArgs = ({ name, args }: ProgramRun): string[] | null => {
  if (READS.has(name)) return args;
  // `aws-vault exec ops -- jeeves-tools …`, and PowerShell's `$r = jeeves-tools …`.
  const direct = args.findIndex(
    (word, at) =>
      namesTools(word) &&
      (args[at - 1] === '--' || (at === 1 && args[0] === '=')),
  );
  if (direct !== -1) return args.slice(direct + 1);
  let at = toolsAt(name.replace(/\.cmd$/, ''), args);
  if (at === -1) return null;
  // `npx -p @karmaniverous/jeeves-tools jeeves-tools …` names it twice.
  while (at < args.length && namesTools(args[at])) at += 1;
  return args.slice(at);
};

/**
 * The command lines `npx -c` and `npm exec -c` run.
 *
 * @param run - The program.
 * @returns Them, usually none.
 */
const calls = ({ name, args }: ProgramRun): string[] =>
  /^(?:npx|npm)(?:\.cmd)?$/.test(name)
    ? args.flatMap((word, at) => {
        if (!CALL_OPTION.test(word)) return [];
        const value = word.indexOf('=') + 1;
        return value > 0 ? [word.slice(value)] : args.slice(at + 1, at + 2);
      })
    : [];

/**
 * The guarded command jeeves-tools' arguments give.
 *
 * @param args - The arguments.
 * @returns It (`destroy`, `fleet init`), or `null`: another command, or help.
 */
const guardedCommand = (args: string[]): string | null => {
  const own = args.filter((_, at) => !VALUE_OPTIONS.has(args[at - 1]));
  if (own.includes('--help') || own.includes('-h')) return null;
  const words = own.filter((word) => !word.startsWith('-'));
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
  const options = { reads: READS, heredocs: true };
  const found = commandRuns(command, powershell, options).flatMap((run) => {
    if (run === null) return [];
    const args = toolsArgs(run);
    return [
      ...(args === null ? [] : [guardedCommand(args)]),
      ...calls(run).flatMap((line) => guardedCommands(line, false)),
    ];
  });
  return [...new Set(found.filter((name) => name !== null))];
};
