import { rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { SESSION_ID } from '../../test/hookInputs.js';
import {
  type SendingSession,
  sendingSession,
} from '../../test/sendingSession.js';
import { A, B } from '../../test/sharingSession.js';
import type { HookEnv } from '../settings.js';

let open: SendingSession | undefined;
afterEach(async () => {
  await open?.remove();
  open = undefined;
});

const ON = { sharing: 'on', level: 'session' } as const;
const OFF = { sharing: 'off', level: 'session' } as const;
const ASK = { sharing: 'ask' } as const;

/** A person's own computer, set up to send with a key. */
const KEY: HookEnv = {
  CLAUDE_PLUGIN_OPTION_SHARE_TRANSCRIPTS: 'true',
  CLAUDE_PLUGIN_OPTION_TRANSCRIPT_PROJECTS: '["/home/ann/work"]',
  CLAUDE_PLUGIN_OPTION_MCP_KEY: 'key-1',
};

/** Where requests went, the check of the server at the start left out. */
const urls = (it: SendingSession): string[] =>
  it.server.fetch.mock.calls
    .map(([url]) => url as string)
    .filter((url) => !url.endsWith('/status'));

/** A started session in which the person said "one". */
const started = async (
  instances: Parameters<typeof sendingSession>[0] = [A],
  env: HookEnv = {},
): Promise<SendingSession> => {
  open = await sendingSession(instances, env);
  await open.start();
  await open.say('one');
  return open;
};

describe('a log is sent', () => {
  it(
    'only once the person chose, from its beginning, with the pass',
    {
      meta: {
        harm: 'access',
        catches:
          'A conversation is sent before the person has chosen an instance.',
      },
    },
    async () => {
      const it = await started();
      await it.answer(A, ASK);
      await it.send();
      expect(urls(it)).toEqual([]);
      await it.say('two');
      await it.choose(A, ON);
      expect(it.server.tickets).toEqual(['ticket-1']);
      await it.send();
      expect(it.sent()).toEqual([['one', 'two']]);
      expect(it.server.posts[0]).toMatchObject({
        pass: 'pass-1',
        key: undefined,
        chunk: { keyVia: 'pass', participant: null, agentId: null },
      });
    },
  );

  it(
    'to the chosen instance alone',
    {
      meta: {
        harm: 'access',
        catches: 'The instance that was not chosen gets the conversation too.',
      },
    },
    async () => {
      const it = await started([A, B]);
      await it.answer(A, ASK);
      await it.answer(B, ASK);
      await it.choose(A, OFF);
      await it.choose(B, ON);
      await it.send(A);
      expect(it.sent()).toEqual([]);
      await it.send(B);
      expect(it.sent()).toEqual([['one']]);
      expect(urls(it)).toEqual([
        `${B.publicUrl}/api/transcript-pass`,
        `${B.publicUrl}/event`,
      ]);
    },
  );

  it(
    'to nobody while two are on',
    {
      meta: {
        harm: 'access',
        catches:
          'Two instances that are both on both get the conversation, although it may go to one at most.',
      },
    },
    async () => {
      const it = await started([A, B]);
      await it.answer(A, { ...ON, level: 'project' });
      await it.answer(B, { ...ON, level: 'project' });
      await it.send(A);
      await it.send(B);
      expect(urls(it)).toEqual([]);
    },
  );

  it.each([
    ['is missing', (path: string) => rm(path)],
    ["can't be read", (path: string) => writeFile(path, '{"v":9}')],
  ])(
    'to nobody when the shared file %s',
    {
      meta: {
        harm: 'access',
        catches:
          "When the record of the person's choice cannot be read, the conversation is sent anyway.",
      },
    },
    async (_, spoil) => {
      const it = await started();
      await it.answer(A, ON);
      await spoil(join(it.jeevesDir, 'sessions', `${SESSION_ID}.json`));
      await it.send();
      expect(it.sent()).toEqual([]);
    },
  );

  it.each<[string, HookEnv]>([
    [
      'sharing was switched off',
      { CLAUDE_PLUGIN_OPTION_SHARE_TRANSCRIPTS: 'false' },
    ],
    [
      'the folder is no longer listed',
      { CLAUDE_PLUGIN_OPTION_TRANSCRIPT_PROJECTS: '["/elsewhere"]' },
    ],
  ])(
    'no more once %s on this machine',
    {
      meta: {
        harm: 'access',
        catches:
          'Switching sharing off on this computer does not stop a session that is already being sent.',
      },
    },
    async (_, env) => {
      const it = await started();
      await it.answer(A, ON);
      it.env(env);
      await it.send();
      expect(it.sent()).toEqual([]);
    },
  );

  it.each<[string, (it: SendingSession) => Promise<unknown>]>([
    ['another plugin took over', (it) => it.choose(A, OFF)],
    [
      "the shared file can't be read",
      (it) =>
        writeFile(join(it.jeevesDir, 'sessions', `${SESSION_ID}.json`), '{'),
    ],
  ])(
    'no further once %s between two batches',
    {
      meta: {
        harm: 'access',
        catches:
          'A long send goes on after the person has chosen another instance in the middle of it.',
      },
    },
    async (_, change) => {
      const it = await started();
      await it.answer(A, ON);
      // Two chunks, each with one line.
      await it.say('x'.repeat(600_000), 'y'.repeat(600_000));
      const take = it.server.fetch.getMockImplementation();
      it.server.fetch.mockImplementation(async (...args) => {
        await change(it);
        return take!(...args);
      });
      await it.send();
      expect(it.server.posts).toHaveLength(1);
      // What arrived is not sent again.
      expect((await it.state()).logs.main.acked).toBeGreaterThan(600_000);
    },
  );
});

describe('the MCP key', () => {
  it(
    "doesn't overrule an off",
    {
      meta: {
        harm: 'access',
        catches: "A key on this computer overrules the person's off.",
      },
    },
    async () => {
      const it = await started([A], KEY);
      await it.answer(A, OFF);
      await it.send();
      expect(it.sent()).toEqual([]);
    },
  );
});
