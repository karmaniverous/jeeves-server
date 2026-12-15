/**
 * Reads a `Bash` or `PowerShell` command for what the PR review hooks gate (Claude plugin spec Decisions 72, 73): a pull request opened (and whether positively as a draft), one marked ready for review, and a `git push`, through `gh`, `curl` and `git`. Pure.
 *
 * Each simple command is read from its words ({@link readCommands}), so
 * text inside quotes or a heredoc (a PR body, a commit message) is never read
 * as a command. A program is named by its first word, after assignments,
 * shell keywords and PowerShell's `&`, by its base name without `.exe`,
 * whatever its case.
 *
 * @packageDocumentation
 */

import { innerCommand, program, runsInput } from './programs.js';
import type { ReadCommand } from './reader.js';
import { readCommands } from './words.js';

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

/** `git` options whose value is the next word. */
const GIT_VALUE_OPTIONS = new Set([
  '-C',
  '-c',
  '--git-dir',
  '--work-tree',
  '--namespace',
  '--config-env',
]);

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
 * What one simple command does.
 *
 * @param words - Its words.
 * @param powershell - It is PowerShell.
 * @param depth - How many shells and `eval`s it is inside.
 * @returns Its actions.
 */
const simpleActions = (
  words: string[],
  powershell: boolean,
  depth: number,
): PullRequestActions => {
  const { name, args } = program(words);
  const inner = innerCommand(name, args, powershell);
  if (inner !== null)
    return commandActions(inner.command, inner.powershell, depth + 1);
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
 * Text that names marking a pull request ready: `pr ready` (not undone on
 * the same line), the REST path or the GraphQL mutation.
 */
const READY_TEXT =
  /ready_for_review|markPullRequestReadyForReview|\bpr\s+ready\b(?![^\n]*--undo)/;

/** How deep shells and `eval`s may nest before a command can't be read. */
const MAX_DEPTH = 16;

/** What a command the reader can't follow is taken to do. */
const UNREADABLE: PullRequestActions = {
  ...NO_ACTIONS,
  marksReady: true,
  pushes: true,
};

/**
 * Whether a command, or one it pipes into (`|`, `|&`), runs its input as a
 * command (`cat <<'EOF' | bash`).
 *
 * @param command - The command's text.
 * @param commands - Its simple commands.
 * @param index - The command asked about.
 * @returns Whether it does.
 */
const runByShell = (
  command: string,
  commands: ReadCommand[],
  index: number,
): boolean => {
  if (runsInput(program(commands[index].words).name)) return true;
  const { end } = commands[index];
  const next = commands.findIndex(({ start }) =>
    ['|', '|&'].includes(command.slice(end, start).trim()),
  );
  return next !== -1 && runByShell(command, commands, next);
};

/**
 * The command's text, when it opens a pull request, with the commands that
 * do blanked out and the heredoc bodies no shell runs (a PR body written to
 * a file or fed to the create), so a PR body doesn't count for the text
 * check.
 *
 * @param command - The command.
 * @param read - Its simple commands and heredoc bodies.
 * @param each - What each command does.
 * @returns The text the check reads.
 */
const outsideCreates = (
  command: string,
  { commands, bodies }: ReturnType<typeof readCommands>,
  each: PullRequestActions[],
): string => {
  if (!each.some(({ creates }) => creates)) return command;
  const spans = [
    ...commands.filter((_, index) => each[index].creates),
    ...bodies.filter(({ owner }) => {
      const index = commands.findIndex(({ start }) => start === owner);
      return index !== -1 && !runByShell(command, commands, index);
    }),
  ];
  return spans.reduce(
    (text, { start, end }) =>
      text.slice(0, start) + ' '.repeat(end - start) + text.slice(end),
    command,
  );
};

/**
 * What a shell command does: each action, if any simple command in it does
 * it. A command whose text, outside the commands that open a pull request,
 * names marking ready (`READY_TEXT`) counts as marking ready however it is
 * written, since no reader follows every shell form. A command nested more
 * than `MAX_DEPTH` shells deep, or one whose reading throws, counts as
 * pushing and marking ready.
 *
 * @param command - The command, as Claude sent it.
 * @param powershell - It is a PowerShell command.
 * @param depth - How many shells and `eval`s it is inside.
 * @returns Its actions.
 */
export function commandActions(
  command: string,
  powershell = false,
  depth = 0,
): PullRequestActions {
  if (depth > MAX_DEPTH) return UNREADABLE;
  let read: ReturnType<typeof readCommands>;
  try {
    read = readCommands(command, powershell);
  } catch {
    return UNREADABLE;
  }
  const each = read.commands.map(({ words }) =>
    simpleActions(words, powershell, depth),
  );
  const actions = each.reduce(
    (all, part) => ({
      creates: all.creates || part.creates,
      createsReady: all.createsReady || part.createsReady,
      marksReady: all.marksReady || part.marksReady,
      pushes: all.pushes || part.pushes,
    }),
    NO_ACTIONS,
  );
  return depth === 0 && READY_TEXT.test(outsideCreates(command, read, each))
    ? { ...actions, marksReady: true }
    : actions;
}
