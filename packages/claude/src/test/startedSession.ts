/**
 * A session with something said in it, for the tests of tickets. Test support only.
 *
 * @packageDocumentation
 */

import { afterEach } from 'vitest';

import type { HookEnv } from '../hooks/settings.js';
import { type SendingSession, sendingSession } from './sendingSession.js';
import { A } from './sharingSession.js';

let open: SendingSession | undefined;
afterEach(async () => {
  await open?.remove();
  open = undefined;
});

/** Saved, by the session's own setting. */
export const ON = { sharing: 'on', level: 'session' } as const;

/** Not saved, by the same. */
export const OFF = { sharing: 'off', level: 'session' } as const;

/** What `fetch` throws when a proxy answers a tunnel with this status. */
export const refusal = (status: number): Error =>
  new TypeError('fetch failed', {
    cause: new Error('Request was cancelled.', {
      cause: new Error(
        `Proxy response (${String(status)}) !== 200 when HTTP Tunneling`,
      ),
    }),
  });

/** A started session. */
export const started = async (
  env: HookEnv = {},
  instances: Parameters<typeof sendingSession>[0] = [A],
): Promise<SendingSession> => {
  open = await sendingSession(instances, env);
  await open.start();
  await open.say('one');
  return open;
};
