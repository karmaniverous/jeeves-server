/**
 * Whether a shell command's text names marking a pull request ready (the text check of the PR review hooks), leaving out, when the command opens a pull request, its own text, its body and comments, and `pr ready` prose where it can't act on GitHub. Pure.
 *
 * @packageDocumentation
 */

import { program, programName, runsInput } from './programs.js';
import type { ReadCommand, Span } from './reader.js';
import type { readCommands } from './words.js';

/** Prose that names marking ready: `pr ready`, not undone on the same line. */
const PR_READY = /\bpr\s+ready\b(?![^\n]*--undo)/;

/** The API names for marking ready: the REST path and the GraphQL mutation. */
const API_READY = /ready_for_review|markPullRequestReadyForReview/;

/**
 * Whether a word names a program that could mark a pull request ready from
 * its arguments or its input: `gh`, `curl`, a shell or an evaluator.
 *
 * @param word - The word.
 * @returns Whether it does.
 */
const actsOnGitHub = (word: string): boolean => {
  const name = programName(word);
  return name === 'gh' || name === 'curl' || runsInput(name);
};

/**
 * A command and the commands it pipes into (`|`, `|&`), in order.
 *
 * @param command - The command's text.
 * @param commands - Its simple commands.
 * @param index - The first command.
 * @returns Their positions.
 */
const pipeline = (
  command: string,
  commands: ReadCommand[],
  index: number,
): number[] => {
  const { end } = commands[index];
  const next = commands.findIndex(({ start }) =>
    ['|', '|&'].includes(command.slice(end, start).trim()),
  );
  return [index, ...(next === -1 ? [] : pipeline(command, commands, next))];
};

/**
 * The command's text with each list of spans hidden or shown in turn.
 *
 * @param command - The command.
 * @param steps - The spans, and whether each list hides them.
 * @returns The text with hidden characters as spaces.
 */
const showing = (command: string, steps: [Span[], boolean][]): string => {
  const hidden = new Array<boolean>(command.length).fill(false);
  for (const [spans, hide] of steps)
    for (const { start, end } of spans) hidden.fill(hide, start, end);
  return command.replace(/[\s\S]/g, (char, at: number) =>
    hidden[at] ? ' ' : char,
  );
};

/**
 * Whether the command's text names marking a pull request ready. When the
 * command opens one, its own text, the heredoc bodies fed to it and `#`
 * comments are left out. The API names count anywhere else but in `git`
 * commands and their heredocs (a commit message), while the prose
 * `pr ready` counts only in commands that reach GitHub (naming `gh`,
 * `curl`, a shell or an evaluator, or piping into one), the bodies they
 * read, and text outside every command. So a PR body in a heredoc, a
 * here-string, a variable or a file written first doesn't count, while
 * `gh pr ready`, a GraphQL query in a variable or an API call beside the
 * create does.
 *
 * @param command - The command.
 * @param read - Its simple commands, heredoc bodies and comments.
 * @param creates - Whether each command opens a pull request.
 * @returns Whether it does.
 */
export const namesReady = (
  command: string,
  { commands, bodies, comments }: ReturnType<typeof readCommands>,
  creates: boolean[],
): boolean => {
  if (!creates.includes(true)) {
    return PR_READY.test(command) || API_READY.test(command);
  }
  const lines = commands.map((_, index) => pipeline(command, commands, index));
  const kept = lines.map((line) =>
    line.some((at) => !creates[at] && commands[at].words.some(actsOnGitHub)),
  );
  const owners = bodies.map(({ owner }) =>
    commands.findIndex(({ start }) => start === owner),
  );
  const keptBody = owners.map((index) => index === -1 || kept[index]);
  const fed = owners.map(
    (index, at) => !keptBody[at] && lines[index].some((line) => creates[line]),
  );
  const createSpans = commands.filter((_, at) => creates[at]);
  const git = commands.map(({ words }) => program(words).name === 'git');
  const apiText = showing(command, [
    [commands.filter((_, at) => git[at]), true],
    [bodies.filter((_, at) => fed[at] || git[owners[at]]), true],
    [createSpans, true],
    [comments, true],
  ]);
  // Hide what can't reach GitHub, show what can, then hide the creates and
  // comments inside what was shown: the order matters.
  const prText = showing(command, [
    [commands.filter((_, at) => !kept[at]), true],
    [bodies.filter((_, at) => !keptBody[at]), true],
    [commands.filter((_, at) => kept[at]), false],
    [bodies.filter((_, at) => keptBody[at]), false],
    [createSpans, true],
    [comments, true],
  ]);
  return API_READY.test(apiText) || PR_READY.test(prText);
};
