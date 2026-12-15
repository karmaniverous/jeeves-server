/**
 * Reads a `Bash` or `PowerShell` command for what the PR review hooks gate (Claude plugin spec Decisions 72, 73): a pull request opened (and whether positively as a draft), one marked ready for review, and a `git push`, through `gh`, `curl` and `git`. Pure.
 *
 * Each simple command is read from its words ({@link commandWordLists}), so
 * text inside quotes or a heredoc (a PR body, a commit message) is never read
 * as a command. A program is named by its first word, after assignments,
 * shell keywords and PowerShell's `&`, by its base name without `.exe`,
 * whatever its case.
 *
 * @packageDocumentation
 */

import { commandWordLists } from './words.js';

/** What a command does, as far as the hooks care. */
export interface PullRequestActions {
  /** It opens a pull request. */
  creates: boolean;
  /** It opens one that isn't positively a draft. */
  createsReady: boolean;
  /** It marks a pull request ready for review. */
  marksReady: boolean;
  /** It pushes commits. */
  pushes: boolean;
}

/** Nothing the hooks care about. */
export const NO_ACTIONS: PullRequestActions = {
  creates: false,
  createsReady: false,
  marksReady: false,
  pushes: false,
};

/** Shell keywords that may come before a program. */
const LEADERS = new Set([
  '!',
  '{',
  'if',
  'then',
  'else',
  'elif',
  'while',
  'until',
  'do',
]);

/** Programs that run the program after them (and their own options). */
const WRAPPERS = new Set([
  'command',
  'env',
  'exec',
  'nice',
  'nohup',
  'sudo',
  'time',
  'xargs',
]);

/** Shells whose `-c` (or `-lc`, `-ec`…) argument is a command. */
const SHELLS = new Set(['bash', 'sh', 'zsh', 'dash', 'ksh']);

/** PowerShells whose `-c`/`-Command` arguments are a command. */
const POWERSHELLS = new Set(['pwsh', 'powershell']);

/** Programs whose arguments, joined, are a command in the same shell. */
const EVALUATORS = new Set(['eval', 'iex', 'invoke-expression']);

/** `git` options whose value is the next word. */
const GIT_VALUE_OPTIONS = new Set([
  '-C',
  '-c',
  '--git-dir',
  '--work-tree',
  '--namespace',
  '--config-env',
]);

/** A `NAME=value` assignment before a program. */
const ASSIGNMENT = /^\w+=/;

/** A REST path or URL that lists or opens a repository's pull requests. */
const PULLS_PATH =
  /^(?:https?:\/\/\S*?\/|\/)?repos\/[^/]+\/[^/]+\/pulls(?:[?#].*)?$/;

/** The REST path that marks a pull request ready. */
const READY_PATH = /\/ready_for_review(?:[/?#].*)?$/;

/** The GraphQL mutation that marks a pull request ready. */
const READY_MUTATION = 'markPullRequestReadyForReview';

/** A JSON body field that makes a draft. */
const DRAFT_JSON = /"draft"\s*:\s*true\b/;

/** `gh api` options that send a field (and so a POST, unless a method says otherwise). */
const GH_FIELDS = new Set(['-f', '-F', '--field', '--raw-field', '--input']);

/** `curl` options that send a body. */
const CURL_DATA = /^(?:-d|--data(?:-[\w-]+)?|--json)$/;

/** Options that name the method. */
const METHODS = new Set(['-X', '--method', '--request']);

/**
 * A program's name from its word: the base name, without `.exe`, lowercase.
 *
 * @param word - The first word.
 * @returns The name.
 */
const programName = (word: string): string =>
  word
    .replace(/^.*[\\/]/, '')
    .replace(/\.exe$/i, '')
    .toLowerCase();

/**
 * A command's words from its program on.
 *
 * @param words - The simple command's words.
 * @returns The program's name and its arguments.
 */
const program = (words: string[]): { name: string; args: string[] } => {
  let at = 0;
  let wrapped = false;
  while (
    at < words.length &&
    (LEADERS.has(words[at]) ||
      ASSIGNMENT.test(words[at]) ||
      WRAPPERS.has(programName(words[at])) ||
      (wrapped && words[at].startsWith('-')))
  ) {
    wrapped ||= WRAPPERS.has(programName(words[at]));
    at++;
  }
  return { name: programName(words[at] ?? ''), args: words.slice(at + 1) };
};

/**
 * The values given to options: the word after each one, or what follows
 * `=` (`--method=POST`).
 *
 * @param args - The arguments.
 * @param options - Whether a word is one of the options.
 * @returns The values.
 */
const optionValues = (
  args: string[],
  options: (word: string) => boolean,
): string[] =>
  args.flatMap((word, at) => {
    const eq = word.indexOf('=');
    if (eq > 0 && options(word.slice(0, eq))) return [word.slice(eq + 1)];
    return options(word) && at + 1 < args.length ? [args[at + 1]] : [];
  });

/**
 * What a `gh api` or `curl` call does.
 *
 * @param args - Its arguments.
 * @param curl - It is `curl`, whose bodies are spelled differently.
 * @returns Its actions.
 */
const apiActions = (args: string[], curl: boolean): PullRequestActions => {
  const isBody = curl
    ? (word: string) => CURL_DATA.test(word)
    : (word: string) => GH_FIELDS.has(word);
  const method = optionValues(args, (word) => METHODS.has(word)).at(0);
  const bodies = optionValues(args, isBody);
  const writing =
    method === undefined
      ? args.some((word) => isBody(word.split('=')[0]))
      : method.toUpperCase() !== 'GET';
  const creates = writing && args.some((word) => PULLS_PATH.test(word));
  const draft = bodies.some((body) =>
    curl ? DRAFT_JSON.test(body) : /^draft=true$/i.test(body),
  );
  return {
    creates,
    createsReady: creates && !draft,
    marksReady:
      writing &&
      args.some(
        (word) => READY_PATH.test(word) || word.includes(READY_MUTATION),
      ),
    pushes: false,
  };
};

/**
 * Whether `git`'s arguments push: `push` after git's own options.
 *
 * @param args - `git`'s arguments.
 * @returns Whether they do.
 */
const gitPushes = (args: string[]): boolean => {
  let at = 0;
  while (at < args.length && args[at].startsWith('-'))
    at += GIT_VALUE_OPTIONS.has(args[at]) ? 2 : 1;
  return args[at] === 'push';
};

/**
 * The command a shell, PowerShell or `eval` runs from its arguments.
 *
 * @param name - The program's name.
 * @param args - Its arguments.
 * @param powershell - The outer command is PowerShell.
 * @returns The command and its shell, or `null` when it runs none.
 */
const innerCommand = (
  name: string,
  args: string[],
  powershell: boolean,
): { command: string; powershell: boolean } | null => {
  if (EVALUATORS.has(name)) return { command: args.join(' '), powershell };
  if (SHELLS.has(name)) {
    const at = args.findIndex((word) => /^-[a-z]*c[a-z]*$/.test(word));
    return at === -1 || at + 1 >= args.length
      ? null
      : { command: args[at + 1], powershell: false };
  }
  if (!POWERSHELLS.has(name)) return null;
  const at = args.findIndex((word) => /^-c(?:ommand)?$/i.test(word));
  return at === -1
    ? null
    : { command: args.slice(at + 1).join(' '), powershell: true };
};

/**
 * What one simple command does.
 *
 * @param words - Its words.
 * @param powershell - It is PowerShell.
 * @returns Its actions.
 */
const simpleActions = (
  words: string[],
  powershell: boolean,
): PullRequestActions => {
  const { name, args } = program(words);
  const inner = innerCommand(name, args, powershell);
  if (inner !== null) return commandActions(inner.command, inner.powershell);
  if (name === 'git') return { ...NO_ACTIONS, pushes: gitPushes(args) };
  if (name === 'curl') return apiActions(args, true);
  if (name !== 'gh') return NO_ACTIONS;
  const [group, verb] = args;
  if (group === 'api') return apiActions(args.slice(1), false);
  if (group !== 'pr') return NO_ACTIONS;
  if (verb === 'create') {
    const draft = args.some(
      (word) => word === '-d' || word === '--draft' || word === '--draft=true',
    );
    return { ...NO_ACTIONS, creates: true, createsReady: !draft };
  }
  if (verb === 'ready')
    return { ...NO_ACTIONS, marksReady: !args.includes('--undo') };
  return NO_ACTIONS;
};

/**
 * What a shell command does: each action, if any simple command in it does
 * it.
 *
 * @param command - The command, as Claude sent it.
 * @param powershell - It is a PowerShell command.
 * @returns Its actions.
 */
export function commandActions(
  command: string,
  powershell = false,
): PullRequestActions {
  return commandWordLists(command, powershell)
    .map((words) => simpleActions(words, powershell))
    .reduce(
      (all, part) => ({
        creates: all.creates || part.creates,
        createsReady: all.createsReady || part.createsReady,
        marksReady: all.marksReady || part.marksReady,
        pushes: all.pushes || part.pushes,
      }),
      NO_ACTIONS,
    );
}
