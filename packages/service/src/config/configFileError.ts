/**
 * What is wrong with a config file, in two wordings: the error's message names the file (the log, a failed start), and its `problem` leaves the host's path out (replies and the Connect page). A JSON syntax error is told by its line, never by the text around it, which may be a secret. Pure.
 *
 * @packageDocumentation
 */

import { errorText } from '../util/errorText.js';

/**
 * A config file that can't be loaded. It has no `cause`: a `JSON.parse` error
 * quotes the text, and a logged error prints its causes.
 */
export class ConfigFileError extends Error {
  /** What is wrong, without the file's path. */
  readonly problem: string;

  /**
   * @param message - What is wrong, naming the file.
   * @param problem - The same without the file's path.
   */
  constructor(message: string, problem: string) {
    super(message);
    this.name = 'ConfigFileError';
    this.problem = problem;
  }
}

/** How V8 quotes the text around a syntax error. */
const QUOTED_CONTEXT = /, (\.\.\.)?"([\s\S]*)"(?:\.\.\.)? is not valid JSON$/;

/** Characters V8 quotes before the error when it cuts the text there. */
const CONTEXT_BEFORE = 10;

/**
 * Word a `JSON.parse` error without quoting the text.
 *
 * @param text - The text that didn't parse.
 * @param error - What `JSON.parse` threw.
 * @returns The problem, with its line where the error tells it.
 */
export function jsonProblem(text: string, error: unknown): string {
  const message = errorText(error);
  const quoted = QUOTED_CONTEXT.exec(message);
  if (!quoted) return message;
  const [, cut, context] = quoted;
  const at = text.indexOf(context) + (cut ? CONTEXT_BEFORE : 0);
  const line = text.slice(0, at).split('\n').length;
  return `${message.slice(0, quoted.index)} near line ${String(line)}`;
}

/**
 * What is wrong, without the host's path, for whoever may be told.
 *
 * @param error - What loading the config threw.
 * @returns The problem.
 */
export function configProblem(error: unknown): string {
  if (error instanceof ConfigFileError) return error.problem;
  const code = (error as NodeJS.ErrnoException | null)?.code;
  // A file system error's message names the path.
  return code
    ? `The config file could not be read (${code})`
    : errorText(error);
}
