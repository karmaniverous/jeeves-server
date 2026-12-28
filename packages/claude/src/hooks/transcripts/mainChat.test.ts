/**
 * A claude.ai project's main chat, by what the network it is in now lets through.
 */

import { describe, expect, it } from 'vitest';

import { hangingFetch, PASS } from '../../test/eventServer.js';
import { hookInputs } from '../../test/hookInputs.js';
import {
  chooseOther,
  end,
  inMain,
  inThread,
  mainChat,
  ON,
  project,
  REFUSED,
  sendAll,
} from '../../test/outboxSession.js';
import type { SendingSession } from '../../test/sendingSession.js';
import { A } from '../../test/sharingSession.js';
import type { HookEnv } from '../settings.js';
import { HEALTH_PATH } from './reach.js';
import { ASK_AGAIN_MS, TICKET_MS } from './ticket.js';

/** A key is set up in the environment, as before 3.23. */
const KEYED: HookEnv = {
  JEEVES_SHARE_TRANSCRIPTS: 'true',
  JEEVES_TRANSCRIPT_PROJECTS: '/home/ann',
};

/** The chat moves to an environment whose network lets the hooks through. */
const opened = (it: SendingSession): void => {
  it.server.shut = undefined;
};

/** What the hook that sends does at a turn's end. */
const send = async (it: SendingSession): Promise<string[][]> => {
  await it.hook(A, 'stop', hookInputs.stop, { transcript_path: '' });
  return it.sent();
};

/** The main chat, in an environment whose network lets the hooks through. */
const openChat = async (env: HookEnv = {}): Promise<SendingSession> => {
  const it = await project([A], env);
  opened(it);
  await it.prompt(inMain('one'));
  await it.choose(A, ON);
  return it;
};

describe("a project's main chat", () => {
  it.each([{}, KEYED])(
    'is left to Claude where the network refuses the instance, which is no failure (%o)',
    async (env) => {
      const it = await mainChat(undefined, env);
      it.later(ASK_AGAIN_MS);
      // Nor is Claude asked for a new ticket.
      expect(await it.prompt(inMain('two'))).toEqual([null]);
      expect(await send(it)).toEqual([]);
      expect(it.server.tickets).toEqual([]);
      expect((await it.state()).failures.count).toBe(0);
      expect(await sendAll(it, await end(it))).toEqual([
        inMain('one'),
        inMain('two'),
      ]);
    },
  );

  it.each([{}, KEYED])(
    'is sent by the hooks where the network lets them (%o)',
    async (env) => {
      const it = await openChat(env);
      expect(await end(it)).toEqual([]);
      expect(await send(it)).toEqual([[inMain('one')]]);
    },
  );

  it('goes over to the hooks when it moves to an open network, with what is left', async () => {
    const it = await mainChat();
    expect(await sendAll(it, await end(it))).toEqual([inMain('one')]);
    await it.prompt(inMain('two'));
    // Claude doesn't send these.
    await end(it);
    opened(it);
    it.later(TICKET_MS);
    // The ticket ran out meanwhile, so Claude is asked to get another.
    expect(await it.prompt(inMain('three'))).not.toEqual([null]);
    await it.answer(A, ON);
    expect((await it.state()).sending?.pass).toEqual(PASS);
    expect(await end(it)).toEqual([]);
    expect((await send(it)).flat()).toEqual([inMain('two'), inMain('three')]);
  });

  it('goes over to Claude when it moves to one that refuses the instance', async () => {
    const it = await openChat();
    expect(await send(it)).toEqual([[inMain('one')]]);
    it.server.shut = REFUSED;
    await it.prompt(inMain('two'));
    expect(await send(it)).toEqual([]);
    // It says nothing of the network, which nobody can change there.
    expect(await sendAll(it, await end(it))).toEqual([inMain('two')]);
    expect((await it.state()).failures.count).toBe(0);
    opened(it);
    await it.prompt(inMain('three'));
    expect(await end(it)).toEqual([]);
    expect(await send(it)).toEqual([[inMain('three')]]);
  });

  it.each([
    ['the network fails', undefined],
    ['the proxy fails', new Error('Proxy response (502) !== 200')],
  ])('has the hooks try and fail where %s', async (_, cause) => {
    const it = await project();
    it.server.shut = new TypeError('fetch failed', { cause });
    await it.prompt(inMain('one'));
    await it.choose(A, ON);
    expect((await it.state()).failures.count).toBe(1);
    expect(await end(it)).toEqual([]);
    await send(it);
    expect(await sendAll(it, await end(it))).toEqual([inMain('one')]);
  });

  /** Something happens while the network is tried out. */
  const during = (it: SendingSession, happens: () => Promise<unknown>) => {
    const answer = it.server.fetch.getMockImplementation();
    it.server.fetch.mockImplementation(async (url, init) => {
      if ((url as string).endsWith(HEALTH_PATH)) await happens();
      return answer?.(url, init) ?? new Response();
    });
  };

  it('is sent nowhere once another instance has it, chosen while the network is tried', async () => {
    const it = await openChat();
    during(it, () => chooseOther(it));
    expect(await send(it)).toEqual([]);
  });

  it('has no more time to try the network than the hook has', async () => {
    const it = await openChat({
      // 200 ms, after the margin.
      CLAUDE_CODE_SESSIONEND_HOOKS_TIMEOUT_MS: '500',
    });
    it.server.fetch.mockImplementation(hangingFetch());
    const start = Date.now();
    await it.hook(A, 'session-end', hookInputs.sessionEnd, {
      transcript_path: '',
    });
    expect(Date.now() - start).toBeLessThan(1500);
    expect((await it.state()).failures.count).toBe(0);
  });

  it('has the network tried out once in a run of a hook, however much it sends', async () => {
    const it = await openChat();
    for (const letter of ['x', 'y'])
      await it.prompt(inMain(letter.repeat(600_000)));
    const { tries } = it.server;
    expect((await send(it)).length).toBeGreaterThan(1);
    expect(it.server.tries).toBe(tries + 1);
  });

  it('is the only kind of session where the network is tried out', async () => {
    const it = await project();
    await it.prompt(inThread('one'));
    await it.choose(A, ON);
    expect(it.server.tries).toBe(0);
    expect(it.server.tickets).toHaveLength(1);
  });
});
