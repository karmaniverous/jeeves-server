/**
 * Reads a shell command for the jeeves-tools commands that can destroy or overwrite something: `destroy`, `restore`, `move`, `fleet init` and `fleet retire`. By its words, as the PR review hooks read commands, so a script that runs jeeves-tools, a command piped into a shell, or a launcher it doesn't know isn't seen: the question it leads to is a reminder. Pure.
 *
 * @packageDocumentation
 */

import { programName } from '../review/programs.js';
import { commandRuns, type ProgramRun, programRuns } from '../review/runs.js';

/** The command, however a shell names it (`programName` strips `.exe`). */
const NAMES = ['jeeves-tools', 'jeeves-tools.cmd', 'jeeves-tools.ps1'];

/** Read as programs in their own right after a wrapper's options. */
const READS: ReadonlySet<string> = new Set(NAMES);

/** Programs that run one named among their arguments. */
const RUNNERS = new Set([
  ...['npx', 'pnpx', 'bunx'],
  ...['pnpm', 'yarn', 'bun', 'node', 'tsx'],
]);

/** Verbs by which other programs run one: `npm exec`, `nvm exec 24`, `mise x`. */
const EXEC_VERBS = ['exec', 'x'];

/** The option of `npx` and `npm exec` whose value is a command line. */
const CALL_OPTION = /^(?:-[a-z]*c|--call)(?:=|$)/;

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
  if (namesTools(name)) return args;
  let at = args.findIndex(namesTools);
  const runs =
    RUNNERS.has(name.replace(/\.cmd$/, '')) ||
    args.slice(0, at).some((word) => EXEC_VERBS.includes(word));
  if (at === -1 || !runs) return null;
  // `npx -p @karmaniverous/jeeves-tools jeeves-tools …` names it twice.
  while (at < args.length && namesTools(args[at])) at += 1;
  return args.slice(at);
};

/**
 * The command among a program's arguments: after `--`
 * (`aws-vault exec ops -- jeeves-tools …`), or what a PowerShell assignment
 * runs (`$r = jeeves-tools …`).
 *
 * @param run - The program.
 * @returns Its words; none when there is no such command.
 */
const commandAfter = ({ args }: ProgramRun): string[] =>
  args[0] === '='
    ? args.slice(1)
    : args.includes('--')
      ? args.slice(args.indexOf('--') + 1)
      : [];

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

/** How many commands may stand in one another's arguments. */
const MAX_DEPTH = 16;

/** What the guard reads of a command besides what the review hooks do. */
const OPTIONS = { reads: READS, heredocs: true };

/**
 * The guarded jeeves-tools commands one program runs, itself or through the
 * command in its arguments.
 *
 * @param run - The program; `null` for a part that can't be read.
 * @param powershell - It is in a PowerShell command.
 * @param depth - How many programs' arguments it is inside.
 * @returns Them, in order.
 */
const guardedIn = (
  run: ProgramRun | null,
  powershell: boolean,
  depth = 0,
): string[] => {
  if (run === null || depth > MAX_DEPTH) return [];
  const args = toolsArgs(run);
  const own = args === null ? null : guardedCommand(args);
  if (own !== null) return [own];
  return [
    ...programRuns(commandAfter(run), powershell, OPTIONS),
    ...calls(run).flatMap((line) => commandRuns(line, false, OPTIONS)),
  ].flatMap((inner) =>
    inner?.name === '' ? [] : guardedIn(inner, powershell, depth + 1),
  );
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
  const runs = commandRuns(command, powershell, OPTIONS);
  return [...new Set(runs.flatMap((run) => guardedIn(run, powershell)))];
};
