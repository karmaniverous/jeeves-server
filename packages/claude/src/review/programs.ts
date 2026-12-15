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

/** Shells whose `-c` (or `-lc`, `-ec`…) argument is a command. */
const SHELLS = new Set(['bash', 'sh', 'zsh', 'dash', 'ksh']);

/** PowerShells whose arguments after `-Command` are a command. */
const POWERSHELLS = new Set(['pwsh', 'powershell']);

/** Programs whose arguments, joined, are a command in the same shell. */
const EVALUATORS = new Set(['eval', 'iex', 'invoke-expression']);

/** The programs whose actions are read: a wrapper runs the first of these. */
const KNOWN = new Set([
  'git',
  'gh',
  'curl',
  'cmd',
  ...SHELLS,
  ...POWERSHELLS,
  ...EVALUATORS,
]);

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
 * A command's program and its arguments: keywords, assignments and
 * `function NAME` are skipped, and a wrapper gives way to the first known
 * program after it (so its own options and values are skipped).
 *
 * @param words - The simple command's words.
 * @returns The program's name and its arguments.
 */
export const program = (words: string[]): { name: string; args: string[] } => {
  let at = 0;
  while (at < words.length) {
    const word = words[at];
    const name = programName(word);
    const known = WRAPPERS.has(name)
      ? words.findIndex(
          (next, index) => index > at && KNOWN.has(programName(next)),
        )
      : -1;
    if (LEADERS.has(word) || ASSIGNMENT.test(word)) at += 1;
    else if (word === 'function') at += 2;
    else if (known !== -1) at = known;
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
    const rest = COMMAND_OPTION.test(args[0] ?? '') ? args.slice(1) : args;
    return { command: rest.join(' '), powershell };
  }
  const option = SHELLS.has(name)
    ? /^-[a-z]*c[a-z]*$/
    : POWERSHELLS.has(name)
      ? COMMAND_OPTION
      : name === 'cmd'
        ? /^\/[ck]$/i
        : null;
  const at = option === null ? -1 : args.findIndex((word) => option.test(word));
  if (at === -1 || at + 1 >= args.length) return null;
  return SHELLS.has(name)
    ? { command: args[at + 1], powershell: false }
    : { command: args.slice(at + 1).join(' '), powershell: true };
};
