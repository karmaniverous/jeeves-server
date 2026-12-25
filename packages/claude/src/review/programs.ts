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
  env: ['-a', '-u', '-C', '--argv0', '--unset', '--chdir'],
  exec: ['-a'],
  nice: ['-n', '--adjustment'],
  sudo: [
    ...['-u', '-g', '-C', '-D', '-h', '-p', '-r', '-R', '-t', '-T', '-U'],
    ...['--user', '--group', '--chdir', '--chroot', '--host', '--prompt'],
    ...['--role', '--type', '--other-user', '--close-from'],
    '--command-timeout',
  ],
  timeout: ['-k', '-s', '--kill-after', '--signal'],
  xargs: [
    ...['-a', '-d', '-E', '-I', '-L', '-n', '-P', '-s', '--arg-file'],
    ...['--delimiter', '--max-args', '--max-procs', '--max-chars'],
    '--process-slot-var',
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

/** The programs whose actions are read. */
const KNOWN = new Set([
  'git',
  'gh',
  'curl',
  'cmd',
  ...SHELLS,
  ...POWERSHELLS,
  ...EVALUATORS,
]);

/**
 * Whether a program runs what it reads (a shell, PowerShell, `cmd` or an
 * evaluator), so a heredoc fed to it is a command, not text.
 *
 * @param name - The program's name.
 * @returns Whether it does.
 */
export const runsInput = (name: string): boolean =>
  name === 'cmd' ||
  SHELLS.has(name) ||
  POWERSHELLS.has(name) ||
  EVALUATORS.has(name);

/**
 * Whether a program is PowerShell.
 *
 * @param name - The program's name.
 * @returns Whether it is.
 */
export const isPowershell = (name: string): boolean => POWERSHELLS.has(name);

/** `env`'s option whose value is a command line to split and run (`-S` may end a cluster of `env`'s flags, `-iS`). */
const SPLIT_STRING = /^(?:-[0iv]*S|--split-string=?)(.*)$/s;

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
 * When the word there isn't a program the hooks read, an option the table
 * doesn't know may have taken a value, so the first such program later on
 * is taken instead, if there is one: reading a push that isn't there costs
 * a review run, missing one lets an old review count.
 *
 * @param words - The simple command's words.
 * @param at - The wrapper's position.
 * @param name - The wrapper's name.
 * @param reads - Further programs the caller reads.
 * @returns The position of the word after the wrapper's own words.
 */
const afterWrapper = (
  words: string[],
  at: number,
  name: string,
  reads: ReadonlySet<string>,
): number => {
  const known = (word: string): boolean =>
    KNOWN.has(programName(word)) || reads.has(programName(word));
  const valued = WRAPPER_VALUE_OPTIONS[name] ?? [];
  let next = at + 1;
  while (next < words.length && words[next].startsWith('-'))
    next += valued.includes(words[next]) ? 2 : 1;
  next += WRAPPER_POSITIONALS[name] ?? 0;
  const word = words.at(next) ?? '';
  if (known(word) || WRAPPERS.has(programName(word)) || ASSIGNMENT.test(word))
    return next;
  const later = words.findIndex((other, index) => index > next && known(other));
  return later === -1 ? next : later;
};

/**
 * The command line `env -S` (`--split-string`) runs, with the words after
 * it, when the option is among `env`'s own options.
 *
 * @param words - The simple command's words.
 * @param at - `env`'s position.
 * @returns The command line and the words after it, or `null`.
 */
const envSplit = (words: string[], at: number): string[] | null => {
  const valued = WRAPPER_VALUE_OPTIONS.env;
  for (let next = at + 1; next < words.length; next++) {
    const word = words[next];
    if (!word.startsWith('-')) return null;
    if (valued.includes(word)) next += 1;
    const match = SPLIT_STRING.exec(word);
    if (match !== null)
      return match[1] === ''
        ? words.slice(next + 1)
        : [match[1], ...words.slice(next + 1)];
  }
  return null;
};

/**
 * A command's program and its arguments: keywords, assignments,
 * `function NAME` and wrappers (`sudo`, `timeout`… with their own options)
 * are skipped, and `env -S` runs its string as `eval` would.
 *
 * @param words - The simple command's words.
 * @param reads - Programs the caller reads besides the PR review hooks' own,
 *   so that one after a wrapper's unknown options is found too.
 * @returns The program's name and its arguments.
 */
export const program = (
  words: string[],
  reads: ReadonlySet<string> = new Set(),
): { name: string; args: string[] } => {
  let at = 0;
  while (at < words.length) {
    const word = words[at];
    const name = programName(word);
    const split = name === 'env' ? envSplit(words, at) : null;
    if (LEADERS.has(word) || ASSIGNMENT.test(word)) at += 1;
    else if (word === 'function') at += 2;
    else if (split !== null) return { name: 'eval', args: split };
    else if (WRAPPERS.has(name)) at = afterWrapper(words, at, name, reads);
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
