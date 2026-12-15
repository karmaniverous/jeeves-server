/**
 * Whether a shell command's text names marking a pull request ready (the text check of the PR review hooks), leaving out, when the command opens a pull request, the text that can't act on GitHub: the create itself and data such as a PR body. Pure.
 *
 * @packageDocumentation
 */

import { programName, runsInput } from './programs.js';
import type { ReadCommand } from './reader.js';
import type { readCommands } from './words.js';

/**
 * Text that names marking a pull request ready: `pr ready` (not undone on
 * the same line), the REST path or the GraphQL mutation.
 */
const READY_TEXT =
  /ready_for_review|markPullRequestReadyForReview|\bpr\s+ready\b(?![^\n]*--undo)/;

/** A stretch of the command's text. */
interface Span {
  /** Where it starts. */
  start: number;
  /** Where it ends. */
  end: number;
}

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
 * Whether a command, or one it pipes into (`|`, `|&`), names such a program
 * in any word and doesn't open a pull request, so its text (and what it
 * reads) may act on GitHub.
 *
 * @param command - The command's text.
 * @param commands - Its simple commands.
 * @param creates - Whether each opens a pull request.
 * @param index - The command asked about.
 * @returns Whether it does.
 */
const reaches = (
  command: string,
  commands: ReadCommand[],
  creates: boolean[],
  index: number,
): boolean => {
  if (!creates[index] && commands[index].words.some(actsOnGitHub)) return true;
  const { end } = commands[index];
  const next = commands.findIndex(({ start }) =>
    ['|', '|&'].includes(command.slice(end, start).trim()),
  );
  return next !== -1 && reaches(command, commands, creates, next);
};

/**
 * Whether the command's text names marking a pull request ready. When the
 * command opens one, only the commands that reach GitHub and the heredoc
 * bodies they read are checked (with any text outside every command), so a
 * PR body in a heredoc, a here-string, a variable or a file written first
 * doesn't count, while `gh pr ready`, an API call or a shell beside the
 * create does.
 *
 * @param command - The command.
 * @param read - Its simple commands and heredoc bodies.
 * @param creates - Whether each command opens a pull request.
 * @returns Whether it does.
 */
export const namesReady = (
  command: string,
  { commands, bodies }: ReturnType<typeof readCommands>,
  creates: boolean[],
): boolean => {
  if (!creates.includes(true)) return READY_TEXT.test(command);
  const kept = commands.map((_, index) =>
    reaches(command, commands, creates, index),
  );
  const keptBody = bodies.map(({ owner }) => {
    const index = commands.findIndex(({ start }) => start === owner);
    return index === -1 || kept[index];
  });
  const hidden = new Array<boolean>(command.length).fill(false);
  const set = (spans: Span[], value: boolean): void => {
    for (const { start, end } of spans) hidden.fill(value, start, end);
  };
  set([...commands.filter((_, at) => !kept[at])], true);
  set([...bodies.filter((_, at) => !keptBody[at])], true);
  set([...commands.filter((_, at) => kept[at])], false);
  set([...bodies.filter((_, at) => keptBody[at])], false);
  set([...commands.filter((_, at) => creates[at])], true);
  return READY_TEXT.test(
    command.replace(/[\s\S]/g, (char, at: number) => (hidden[at] ? ' ' : char)),
  );
};
