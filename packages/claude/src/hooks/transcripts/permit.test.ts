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
import { LOCK_WAIT_MS } from '../state/lock.js';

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
/** A cloud environment set up to send with a key. */
const SECRET: HookEnv = {
  CLAUDE_CODE_REMOTE: 'true',
  JEEVES_SHARE_TRANSCRIPTS: 'true',
  JEEVES_TRANSCRIPT_PROJECTS: '/home/ann',
  CLAUDE_CODE_USER_EMAIL: 'ann@example.com',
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
  it('only once the person chose, from its beginning, with the pass', async () => {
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
  });

  it('to the chosen instance alone', async () => {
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
  });

  it('to nobody while two are on', async () => {
    const it = await started([A, B]);
    await it.answer(A, { ...ON, level: 'project' });
    await it.answer(B, { ...ON, level: 'project' });
    await it.send(A);
    await it.send(B);
    expect(urls(it)).toEqual([]);
  });

  it.each([
    ['is missing', (path: string) => rm(path)],
    ["can't be read", (path: string) => writeFile(path, '{"v":9}')],
  ])('to nobody when the shared file %s', async (_, spoil) => {
    const it = await started();
    await it.answer(A, ON);
    await spoil(join(it.jeevesDir, 'sessions', `${SESSION_ID}.json`));
    await it.send();
    expect(it.sent()).toEqual([]);
  });

  it.each<[string, HookEnv]>([
    [
      'sharing was switched off',
      { CLAUDE_PLUGIN_OPTION_SHARE_TRANSCRIPTS: 'false' },
    ],
    [
      'the folder is no longer listed',
      { CLAUDE_PLUGIN_OPTION_TRANSCRIPT_PROJECTS: '["/elsewhere"]' },
    ],
  ])('no more once %s on this machine', async (_, env) => {
    const it = await started();
    await it.answer(A, ON);
    it.env(env);
    await it.send();
    expect(it.sent()).toEqual([]);
  });

  it('no text while the state was too busy to note where it goes on', async () => {
    const it = await started([A, B]);
    await it.answer(B, OFF);
    await it.answer(A, OFF);
    await it.answer(A, ON);
    await it.answer(A, OFF);
    await it.say('private');
    const lock = join(it.jeevesDir, A.plugin, `${SESSION_ID}.lock`);
    await writeFile(lock, 'someone');
    // The answer reaches the shared file, not the session's own.
    await it.answer(A, ON);
    await writeFile(lock, 'someone');
    setTimeout(() => void rm(lock, { force: true }), LOCK_WAIT_MS * 1.3);
    await it.send();
    expect(it.sent().flat()).toEqual([]);
  });

  it.each<[string, (it: SendingSession) => Promise<unknown>]>([
    ['another plugin took over', (it) => it.choose(A, OFF)],
    [
      "the shared file can't be read",
      (it) =>
        writeFile(join(it.jeevesDir, 'sessions', `${SESSION_ID}.json`), '{'),
    ],
  ])('no further once %s between two batches', async (_, change) => {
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
  });
});

describe('the MCP key', () => {
  it("goes before a pass on a person's own computer", async () => {
    const it = await started([A], KEY);
    await it.answer(A, ON);
    await it.send();
    expect(it.server.tickets).toEqual([]);
    expect(it.server.posts).toMatchObject([
      { key: 'key-1', chunk: { keyVia: 'local' } },
    ]);
  });

  it('goes before a pass the session has', async () => {
    const it = await started([A], { ...KEY, CLAUDE_PLUGIN_OPTION_MCP_KEY: '' });
    await it.answer(A, ON);
    it.env(KEY);
    await it.send();
    expect(it.server.posts).toMatchObject([{ key: 'key-1' }]);
    expect(it.server.posts[0].pass).toBeUndefined();
  });

  it('that is refused is a failure', async () => {
    const it = await started([A], KEY);
    await it.answer(A, ON);
    it.server.answers = [{ status: 401 }];
    await it.send();
    expect((await it.state()).failures).toMatchObject({
      count: 1,
      lastStatus: 401,
    });
  });

  it('that is missing leaves the choice to the person', async () => {
    const it = await started([A], { ...KEY, CLAUDE_PLUGIN_OPTION_MCP_KEY: '' });
    expect(await it.answer(A, ASK)).not.toBeNull();
    expect((await it.file())?.chosen).toBeNull();
  });

  it('decides alone where no connector answers', async () => {
    const it = await started([A], KEY);
    await it.stop('1');
    await it.stop('1', true);
    await it.send();
    expect(it.sent()).toEqual([['one']]);
  });

  it("doesn't overrule an off", async () => {
    const it = await started([A], KEY);
    await it.answer(A, OFF);
    await it.send();
    expect(it.sent()).toEqual([]);
  });

  it('is no longer used once nothing here says to share: the pass is', async () => {
    const it = await started([A], KEY);
    await it.answer(A, ON);
    it.env({ CLAUDE_PLUGIN_OPTION_SHARE_TRANSCRIPTS: '' });
    await it.send();
    expect(it.server.posts).toMatchObject([{ key: undefined, pass: 'pass-1' }]);
  });

  it('is missed by nobody whose session has a pass', async () => {
    const it = await started([A], { ...KEY, CLAUDE_PLUGIN_OPTION_MCP_KEY: '' });
    await it.answer(A, ON);
    await it.send();
    expect(it.server.posts).toMatchObject([{ pass: 'pass-1' }]);
    expect((await it.state()).failures.count).toBe(0);
  });

  it('of a cloud environment is used until there is a pass, and never after one', async () => {
    const it = await started([A], SECRET);
    it.server.trade = new Error('offline');
    await it.answer(A, ON);
    await it.send();
    expect(it.server.posts[0]).toMatchObject({
      chunk: { keyVia: 'networkSecret', participant: 'ann@example.com' },
    });
    expect(it.server.posts[0].pass).toBeUndefined();
    // The log went, so nothing failed.
    expect((await it.state()).failures.count).toBe(0);
    it.server.trade = {
      status: 200,
      pass: { pass: 'p', expiresAt: '2026-12-15T02:00:00.000Z' },
    };
    await it.say('two');
    await it.send();
    expect(it.server.posts[1]).toMatchObject({
      pass: 'p',
      chunk: { participant: null },
    });
    // It ran out.
    it.later(2 * 60 * 60 * 1000);
    await it.say('three');
    await it.send();
    expect(it.server.posts).toHaveLength(2);
  });

  it('goes to an instance without the tool as before, whatever another has', async () => {
    const { sharing: _, ...old } = A;
    open = await sendingSession([old as unknown as typeof A, B], KEY);
    await open.start();
    await open.say('one');
    await open.answer(B, ON);
    await open.send();
    expect(open.server.posts).toMatchObject([{ key: 'key-1' }]);
  });
});
