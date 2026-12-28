/**
 * Where a session runs, as far as asking about its transcript goes (server spec 3.23, Designs 5, 14, 16 and 19): in a claude.ai project, or its main chat, with somebody there, and in which repository or folder. Reads the environment it is given; asks Git for the repository's address.
 *
 * @packageDocumentation
 */

import { execFile } from 'node:child_process';

import type { HookEnv } from '../settings.js';

/** How long Git gets. */
const GIT_TIMEOUT_MS = 3000;

/**
 * Whether the session belongs to a claude.ai project: its main chat, or one of
 * its threads.
 *
 * @param env - The hook's environment.
 * @returns Whether it does.
 */
export const inClaudeProject = (env: HookEnv): boolean =>
  env.CLAUDE_CODE_PROJECTS_SESSION === '1' ||
  env.CLAUDE_CODE_ENTRYPOINT === 'remote_projects';

/** An envelope, up to the message that woke Claude: the project, and what comes between. */
const TO_MESSAGE =
  /^\s*<wake\b[^>]*>\s*<project\b[^>]*\bid="([^"]+)"[^>]*>((?:(?!<message\b[^<>]*\btrigger="true")[^])*)<message\b/;

/**
 * The project whose main chat a message came into. claude.ai puts a message of
 * a thread into that thread's tag, and one of the main chat into none.
 *
 * @param env - The hook's environment.
 * @param prompt - The message, in its envelope.
 * @returns The project's id, or `null` in a thread and anywhere else.
 */
export const mainChatOf = (env: HookEnv, prompt: string): string | null => {
  const [, project, between] = TO_MESSAGE.exec(prompt) ?? [];
  if (!inClaudeProject(env) || !project) return null;
  // The tags around the messages, without what the messages say.
  const tags = between
    .split('</message>')
    .map((part) => part.replace(/<message\b[^]*/, ''))
    .join('');
  // In a thread that is still open, or in none.
  return tags.lastIndexOf('<thread') > tags.lastIndexOf('</thread>')
    ? null
    : project;
};

/** Whether somebody is there to answer, as far as Claude Code says. */
export type Attended = 'yes' | 'no' | 'unknown';

/**
 * Whether somebody is there to answer. Claude Code sets the variable to `0`
 * in a `claude -p` run.
 *
 * @param env - The hook's environment.
 * @returns What it says.
 */
export const attended = (env: HookEnv): Attended => {
  const said = env.CLAUDE_CODE_SESSION_ATTENDED;
  return said === '1' ? 'yes' : said === '0' ? 'no' : 'unknown';
};

/** `git@github.com:owner/repo.git`. */
const SCP_ADDRESS = /^(?:[^@/]+@)?([^:/]{2,}):(?!\/\/)(.+)$/;

/** What comes before the host, also where the rest is no valid address. A file's has no user. */
const PROTOCOL_AND_USER = /^(?:file:\/\/|[a-z][\w+.-]*:\/\/(?:.*@)?)/i;

/**
 * A repository's address without what differs between its clones: the
 * protocol, a user name, a password, a port, `.git`.
 *
 * @param address - The remote's address.
 * @returns `github.com/owner/repo`; a folder's path as it is.
 */
export const repositoryName = (address: string): string => {
  const scp = SCP_ADDRESS.exec(address);
  const url = scp === null && URL.canParse(address) ? new URL(address) : null;
  const name =
    scp !== null
      ? `${scp[1].toLowerCase()}/${scp[2].replace(/^\/+/, '')}`
      : url === null || url.hostname === ''
        ? address.replace(PROTOCOL_AND_USER, '')
        : `${url.hostname}${url.pathname}`;
  return name.replace(/\/+$/, '').replace(/\.git$/, '');
};

/**
 * The `origin` address of the repository a folder is in.
 *
 * @param cwd - The folder.
 * @returns The address, or `''` without one, or without Git.
 */
const originOf = (cwd: string): Promise<string> =>
  new Promise((resolve) => {
    execFile(
      'git',
      ['-C', cwd, 'remote', 'get-url', 'origin'],
      { timeout: GIT_TIMEOUT_MS, windowsHide: true },
      (error, stdout) => {
        resolve(error === null ? stdout.trim() : '');
      },
    );
  });

/**
 * The project of a session outside claude.ai projects: its repository, else
 * its folder. A cloud session's folder is the same in every container, so
 * there it says nothing.
 *
 * @param cwd - The session's folder.
 * @param remote - A cloud session.
 * @returns Its name, or `null` when it has none.
 */
export const projectName = async (
  cwd: string,
  remote: boolean,
): Promise<string | null> => {
  const origin = await originOf(cwd);
  if (origin !== '') return repositoryName(origin);
  return remote ? null : cwd;
};
