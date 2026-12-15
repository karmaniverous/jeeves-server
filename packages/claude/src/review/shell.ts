/**
 * Reads a `Bash` or `PowerShell` command for what the PR review hooks gate (Claude plugin spec Decision 72): a pull request opened (and whether as a draft), one marked ready for review, and a `git push`, through `gh` and `curl`. Pure.
 *
 * A command is read one part at a time, split at `;`, `&&`, `||`, `|` and line
 * breaks, so the flags of one program are never read as another's. A body the
 * command doesn't show (`gh api --input`, `curl -d @file`) leaves the draft
 * question open, and an open question never denies.
 *
 * @packageDocumentation
 */

import { commandWords } from '../hooks/commandWords.js';

/** What a command does, as far as the hooks care. */
export interface PullRequestActions {
  /** It opens a pull request. */
  creates: boolean;
  /** It opens one that is positively not a draft. */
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

/** `gh pr create`. */
const GH_PR_CREATE = commandWords(['gh'], '', '\\s+pr\\s+create(?=[\\s)]|$)');

/** `gh pr ready`. */
const GH_PR_READY = commandWords(['gh'], '', '\\s+pr\\s+ready(?=[\\s)]|$)');

/** `gh api`. */
const GH_API = commandWords(['gh'], '', '\\s+api(?=[\\s)]|$)');

/** `curl`. */
const CURL = commandWords(['curl']);

/** `git push`, after any of git's own options (`-C <dir>`, `-c <k=v>`, `--no-pager`). */
const GIT_PUSH = commandWords(
  ['git'],
  '',
  '(?:\\s+(?:-[Cc]\\s+\\S+|--?[\\w-]+(?:=\\S*)?))*\\s+push(?=[\\s)]|$)',
);

/** A REST path that lists or opens a repository's pull requests. */
const PULLS_PATH = /repos\/[^/\s'"]+\/[^/\s'"]+\/pulls(?=$|[\s'"?#])/;

/** The REST path, or GraphQL mutation, that marks a pull request ready. */
const READY = /\/ready_for_review(?=$|[\s'"/?#])|markPullRequestReadyForReview/;

/** A body field that makes a draft. */
const DRAFT_TRUE = /\bdraft["']?\s*[:=]\s*["']?true\b/i;

/** `gh pr create --draft` (or `-d`). */
const DRAFT_FLAG = /(?:^|\s)(?:--draft|-d)(?=\s|=|$)/;

/** `gh pr ready --undo`, which turns a pull request back into a draft. */
const UNDO_FLAG = /(?:^|\s)--undo(?=\s|$)/;

/** `gh api` fields, which make a POST unless the method says otherwise. */
const GH_FIELDS = /(?:^|\s)(?:-[fF]|--field|--raw-field|--input)(?=\s|=|$)/;

/** A body `gh api` reads from a file or stdin. */
const GH_INPUT = /(?:^|\s)--input(?=\s|=|$)/;

/** An explicit method: `-X POST`, `--method=PATCH`, `--request PUT`. */
const METHOD = /(?:^|\s)(?:-X|--method|--request)(?:\s+|=)["']?([A-Za-z]+)/;

/** A `curl` body: `-d`, `--data*`, `--json`. */
const CURL_DATA = /(?:^|\s)(?:-d|--data(?:-\w+)?|--json)(?=\s|=|$)/;

/** A `curl` body read from a file. */
const CURL_FILE_DATA = /(?:^|\s)(?:-d|--data(?:-\w+)?|--json)(?:\s+|=)["']?@/;

/** Where one program's command ends. */
const SEPARATOR = /&&|\|\||[;|\n]/;

/** What may come before a part's program: blanks, `(`, `{`, `!`, `$(`, and `NAME=value` assignments. */
const LEAD = /^(?:[\s({!]|\$\(|\w+=\S*\s)*/;

/**
 * Whether a part runs a program, as its first word.
 *
 * @param program - The program's expression, from `commandWords`.
 * @param part - The part.
 * @returns Whether it does; a name further on (`echo gh pr create`) doesn't
 *   count.
 */
const runs = (program: RegExp, part: string): boolean =>
  program.exec(part.replace(LEAD, ''))?.index === 0;

/**
 * Whether a `gh api` or `curl` part sends a body or names a writing method.
 *
 * @param part - The part.
 * @param curl - It is `curl`, whose bodies are spelled differently.
 * @returns Whether it writes.
 */
const writes = (part: string, curl: boolean): boolean => {
  const method = METHOD.exec(part)?.[1]?.toUpperCase();
  if (method !== undefined) return method !== 'GET';
  return (curl ? CURL_DATA : GH_FIELDS).test(part);
};

/**
 * What a `gh api` or `curl` part does.
 *
 * @param part - The part.
 * @param curl - It is `curl`.
 * @returns Its actions.
 */
const apiActions = (part: string, curl: boolean): PullRequestActions => {
  const writing = writes(part, curl);
  const creates = writing && PULLS_PATH.test(part);
  const opaque = curl ? CURL_FILE_DATA.test(part) : GH_INPUT.test(part);
  return {
    creates,
    createsReady: creates && !opaque && !DRAFT_TRUE.test(part),
    marksReady: writing && READY.test(part),
    pushes: false,
  };
};

/**
 * What one part of a command does.
 *
 * @param part - The part.
 * @returns Its actions.
 */
const partActions = (part: string): PullRequestActions => {
  if (runs(GH_PR_CREATE, part))
    return {
      ...NO_ACTIONS,
      creates: true,
      createsReady: !DRAFT_FLAG.test(part),
    };
  if (runs(GH_PR_READY, part))
    return { ...NO_ACTIONS, marksReady: !UNDO_FLAG.test(part) };
  if (runs(GH_API, part)) return apiActions(part, false);
  if (runs(CURL, part)) return apiActions(part, true);
  return { ...NO_ACTIONS, pushes: runs(GIT_PUSH, part) };
};

/**
 * What a shell command does: each action, if any part does it.
 *
 * @param command - The command, as Claude sent it.
 * @returns Its actions.
 */
export const commandActions = (command: string): PullRequestActions =>
  command
    .split(SEPARATOR)
    .map(partActions)
    .reduce(
      (all, part) => ({
        creates: all.creates || part.creates,
        createsReady: all.createsReady || part.createsReady,
        marksReady: all.marksReady || part.marksReady,
        pushes: all.pushes || part.pushes,
      }),
      NO_ACTIONS,
    );
