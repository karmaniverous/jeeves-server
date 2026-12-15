/**
 * Names the program a simple command runs (after shell keywords, assignments and wrappers such as `sudo` or `timeout`), and the command a shell, PowerShell, `cmd` or `eval` runs from its arguments. Pure.
 *
 * @packageDocumentation
 */

/** Shell keywords that may come before a program. */
const LEADERS = new Set([
  '!',
  '{',
  '}',
  'if',
  'then',
  'else',
  'elif',
  'while',
  'until',
  'do',
  'coproc',
]);

/** Programs that run a program given later in their arguments. */
const WRAPPERS = new Set([
  'command',
  'env',
  'exec',
  'nice',
  'nohup',
  'sudo',
  'time',
  'timeout',
  'xargs',
]);

/** Wrapper options whose value is the next word. */
const WRAPPER_VALUE_OPTIONS: Record<string, string[]> = {
  env: ['-u', '-C', '--unset', '--chdir'],
  nice: ['-n', '--adjustment'],
  sudo: [
    '-u',
    '-g',
    '-C',
    '-D',
    '-h',
    '-p',
    '-r',
    '-t',
    '-U',
    '--user',
    '--group',
  ],
  timeout: ['-k', '-s', '--kill-after', '--signal'],
  xargs: [
    '-a',
    '-d',
    '-E',
    '-I',
    '-L',
    '-n',
    '-P',
    '-s',
    '--arg-file',
    '--delimiter',
    '--max-args',
    '--max-procs',
  ],
};

/** Wrappers whose first word after their options is an argument, not the program. */
const WRAPPER_POSITIONALS: Record<string, number> = { timeout: 1 };

/** Shells whose `-c` (or `-lc`, `-ec`…) argument is a command. */
const SHELLS = new Set(['bash', 'sh', 'zsh', 'dash', 'ksh']);

/** PowerShells whose arguments after `-Command` are a command. */
const POWERSHELLS = new Set(['pwsh', 'powershell']);

/** Programs whose arguments, joined, are a command in the same shell. */
const EVALUATORS = new Set(['eval', 'iex', 'invoke-expression']);

/** PowerShell's `-Command`, or any prefix of it from `-c`. */
const COMMAND_OPTION = /^-c(?:o(?:m(?:m(?:a(?:nd?)?)?)?)?)?$/i;

/** A `NAME=value` assignment before a program. */
const ASSIGNMENT = /^\w+=/;

/** A command in another shell: its text, and whether it is PowerShell. */
export interface InnerCommand {
  /** The command. */
  command: string;
  /** It is read as PowerShell (a backtick escapes, `\` is plain). */
  powershell: boolean;
}

/**
 * A program's name from its word: the base name, without `.exe`, lowercase.
 *
 * @param word - The word.
 * @returns The name.
 */
export const programName = (word: string): string =>
  word
    .replace(/^.*[\\/]/, '')
    .replace(/\.exe$/i, '')
    .toLowerCase();

/**
 * Where a wrapper's program starts: past its options (and the values of
 * those that take one, from a short table) and its positional arguments.
 *
 * @param words - The simple command's words.
 * @param at - The wrapper's position.
 * @param name - The wrapper's name.
 * @returns The position of the word after the wrapper's own words.
 */
const afterWrapper = (words: string[], at: number, name: string): number => {
  const valued = WRAPPER_VALUE_OPTIONS[name] ?? [];
  let next = at + 1;
  while (next < words.length && words[next].startsWith('-'))
    next += valued.includes(words[next]) ? 2 : 1;
  return next + (WRAPPER_POSITIONALS[name] ?? 0);
};

/**
 * A command's program and its arguments: keywords, assignments,
 * `function NAME` and wrappers (`sudo`, `timeout`… with their own options)
 * are skipped.
 *
 * @param words - The simple command's words.
 * @returns The program's name and its arguments.
 */
export const program = (words: string[]): { name: string; args: string[] } => {
  let at = 0;
  while (at < words.length) {
    const word = words[at];
    const name = programName(word);
    if (LEADERS.has(word) || ASSIGNMENT.test(word)) at += 1;
    else if (word === 'function') at += 2;
    else if (WRAPPERS.has(name)) at = afterWrapper(words, at, name);
    else return { name, args: words.slice(at + 1) };
  }
  return { name: '', args: [] };
};

/**
 * The command a shell, PowerShell, `cmd` or `eval` runs from its arguments.
 *
 * @param name - The program's name.
 * @param args - Its arguments.
 * @param powershell - The outer command is PowerShell.
 * @returns The command, or `null` when it runs none from its arguments.
 */
export const innerCommand = (
  name: string,
  args: string[],
  powershell: boolean,
): InnerCommand | null => {
  if (EVALUATORS.has(name)) {
    const first = args[0] ?? '';
    const rest =
      first === '--' || COMMAND_OPTION.test(first) ? args.slice(1) : args;
    return { command: rest.join(' '), powershell };
  }
  const option = SHELLS.has(name)
    ? /^-[a-z]*c[a-z]*$/
    : POWERSHELLS.has(name)
      ? COMMAND_OPTION
      : name === 'cmd'
        ? /^\/{1,2}[ck]$/i
        : null;
  const at = option === null ? -1 : args.findIndex((word) => option.test(word));
  if (at === -1 || at + 1 >= args.length) return null;
  return SHELLS.has(name)
    ? { command: args[at + 1], powershell: false }
    : { command: args.slice(at + 1).join(' '), powershell: true };
};
