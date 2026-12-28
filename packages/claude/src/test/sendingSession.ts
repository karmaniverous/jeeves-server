/**
 * A session of `sharingSession.ts` whose log is sent: a fake instance that takes it, Claude Code's log to write to, and the first plugin's state. Writes under the OS temp folder. Test support only.
 *
 * @packageDocumentation
 */

import { randomUUID } from 'node:crypto';
import { appendFile, mkdir, readFile, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import { type StateFile, stateFileSchema } from '../contracts/stateFile.js';
import type { HookRun } from '../hooks/context.js';
import type { HookEnv } from '../hooks/settings.js';
import { type EventServer, eventServer } from './eventServer.js';
import { hookInputs, SESSION_ID } from './hookInputs.js';
import { T0 } from './hookPlugin.js';
import { user } from './logRows.js';
import {
  A,
  type Instance,
  type SharingSession,
  sharingSession,
} from './sharingSession.js';

/** A session whose log is sent. */
export interface SendingSession extends SharingSession {
  server: EventServer;
  /** Claude Code's log. */
  log: string;
  /** Adds messages of the person to it. */
  say: (...texts: string[]) => Promise<void>;
  /** Runs the hook that sends, at the end of a turn. */
  send: (at?: Instance, event?: string, session?: string) => Promise<void>;
  /** What each chunk sent since the last call held, as text. */
  sent: () => string[][];
  /** A plugin's state. */
  state: (at?: Instance) => Promise<StateFile>;
  /** Whether only its user can read a file of the plugin's; always on Windows, which has no such modes. */
  isPrivate: (name: string) => Promise<boolean>;
  /** Moves the clock. */
  later: (ms: number) => void;
}

/**
 * Starts nothing yet: the plugins, the instance and an empty log.
 *
 * @param instances - The instances whose plugins are installed.
 * @param env - The hooks' environment; somebody is there unless it says so.
 * @returns The session.
 */
export const sendingSession = async (
  instances: readonly Instance[] = [A],
  env: HookEnv = {},
): Promise<SendingSession> => {
  const server = eventServer();
  let clock = T0.getTime();
  const more: Partial<HookRun> = {
    fetch: server.fetch,
    now: () => new Date(clock),
  };
  const it = await sharingSession(instances, env, undefined, more);
  const log = join(it.jeevesDir, '..', 'log.jsonl');
  await mkdir(dirname(log), { recursive: true });
  it.input({ transcript_path: log });
  let seen = 0;
  return {
    ...it,
    server,
    log,
    say: (...texts) =>
      appendFile(
        log,
        texts
          .map((text) => {
            const at = new Date(clock).toISOString();
            const row = user(text, { uuid: randomUUID(), timestamp: at });
            return `${JSON.stringify(row)}\n`;
          })
          .join(''),
      ),
    send: async (at = A, event = 'stop', session = SESSION_ID) => {
      await it.hook(at, event, hookInputs.stop, {
        session_id: session,
        // These logs lack the recorded reply, which the hook would wait for.
        last_assistant_message: undefined,
      });
    },
    sent: () => {
      const posts = server.posts.slice(seen);
      seen = server.posts.length;
      return posts.map(({ chunk }) =>
        chunk.lines.map((line) => {
          const { message } = JSON.parse(line) as {
            message: { content: unknown };
          };
          return typeof message.content === 'string'
            ? message.content
            : JSON.stringify(message.content);
        }),
      );
    },
    state: async (at = A) =>
      stateFileSchema.parse(
        JSON.parse(
          await readFile(
            join(it.jeevesDir, at.plugin, `${SESSION_ID}.json`),
            'utf8',
          ),
        ),
      ),
    isPrivate: async (name) =>
      process.platform === 'win32' ||
      ((await stat(join(it.jeevesDir, name))).mode & 0o777) === 0o600,
    later: (ms) => {
      clock += ms;
    },
  };
};
