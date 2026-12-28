import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { PASS_PATH } from '../../contracts/pass.js';
import { PASS } from '../../test/eventServer.js';
import { filled } from '../../test/filled.js';
import { AGENT_ID, SESSION_ID } from '../../test/hookInputs.js';
import {
  type SendingSession,
  sendingSession,
} from '../../test/sendingSession.js';
import { A, B, type Instance } from '../../test/sharingSession.js';
import type { HookEnv } from '../settings.js';
import { TEMPLATES } from '../text.js';
import { ASK_AGAIN_MS, TICKET_MS } from './ticket.js';

let open: SendingSession | undefined;
afterEach(async () => {
  await open?.remove();
  open = undefined;
});

const ON = { sharing: 'on', level: 'session' } as const;
const OFF = { sharing: 'off', level: 'session' } as const;
const CLOUD: HookEnv = { CLAUDE_CODE_REMOTE: 'true' };

/** What `fetch` throws when a proxy answers a tunnel with this status. */
const refusal = (status: number): Error =>
  new TypeError('fetch failed', {
    cause: new Error('Request was cancelled.', {
      cause: new Error(
        `Proxy response (${String(status)}) !== 200 when HTTP Tunneling`,
      ),
    }),
  });

/** A started session. */
const started = async (
  env: HookEnv = {},
  instances: Parameters<typeof sendingSession>[0] = [A],
): Promise<SendingSession> => {
  open = await sendingSession(instances, env);
  await open.start();
  await open.say('one');
  return open;
};

/** What Claude reports of it. */
const BLOCKED = { session: SESSION_ID, blocked: true };

/** The instance's name in the texts. */
const names = { name: A.displayName, host: A.publicHost };

describe('a ticket', () => {
  it('is traded for the pass at once, which only its user can read', async () => {
    const it = await started();
    expect(await it.answer(A, ON)).toBeNull();
    const [url, init] = it.server.fetch.mock.lastCall ?? [];
    expect(url).toBe(`${A.publicUrl}${PASS_PATH}`);
    expect(init).toMatchObject({
      method: 'POST',
      body: '{"ticket":"ticket-1"}',
      redirect: 'manual',
    });
    expect((await it.state()).sending).toEqual({ pass: PASS });
    expect(await it.isPrivate(`${A.plugin}/${SESSION_ID}.json`)).toBe(true);
  });

  it('waits for the other instance to have answered', async () => {
    const it = await started({}, [A, B]);
    await it.answer(A, { sharing: 'on', level: 'person' });
    expect(it.server.tickets).toEqual([]);
    await it.answer(B, { sharing: 'off', level: 'person' });
    await it.send();
    expect(it.server.tickets).toEqual(['ticket-1']);
    expect(it.sent()).toEqual([['one']]);
  });

  it("is traded at the person's next message too", async () => {
    const it = await started({}, [A, B]);
    await it.answer(A, { sharing: 'on', level: 'person' });
    await it.answer(B, { sharing: 'off', level: 'person' });
    await it.prompt();
    expect(it.server.tickets).toEqual(['ticket-1']);
  });

  it.each([
    ['the server fails', { status: 500, pass: PASS }, 500],
    [
      'the answer holds no pass',
      { status: 200, pass: {} as typeof PASS },
      'invalid',
    ],
    ['the network fails', new TypeError('fetch failed'), 'network'],
    ["the person's own proxy refuses", refusal(403), 'network'],
  ])(
    'is tried again when %s, until it is too old, each a failure',
    async (_, trade, lastStatus) => {
      const it = await started();
      it.server.trade = trade;
      await it.answer(A, ON);
      await it.send();
      expect(it.server.tickets).toHaveLength(2);
      // Nor does Claude get another: it would fare no better.
      expect(await it.prompt()).toEqual([null]);
      it.later(TICKET_MS);
      await it.send();
      expect(it.server.tickets).toHaveLength(3);
      expect((await it.state()).failures).toMatchObject({
        count: 3,
        lastStatus,
      });
      expect(it.sent()).toEqual([]);
    },
  );

  it('that fails is a failure where a key was meant to be set, but is not', async () => {
    const it = await started({
      CLAUDE_PLUGIN_OPTION_SHARE_TRANSCRIPTS: 'true',
      CLAUDE_PLUGIN_OPTION_TRANSCRIPT_PROJECTS: '["/home/ann/work"]',
    });
    it.server.trade = { status: 500 };
    await it.answer(A, ON);
    expect((await it.state()).failures.count).toBe(1);
  });

  it('that is traded drops how far a line got, which was with another pass', async () => {
    const it = await started();
    const path = join(it.jeevesDir, A.plugin, `${SESSION_ID}.json`);
    const sending = { part: { key: 'line', sent: 1 } };
    await writeFile(path, JSON.stringify({ ...(await it.state()), sending }));
    await it.answer(A, ON);
    expect((await it.state()).sending).toEqual({ pass: PASS });
  });

  it('that is refused is let go', async () => {
    const it = await started();
    it.server.trade = { status: 401 };
    await it.answer(A, ON);
    await it.send();
    expect(it.server.tickets).toHaveLength(1);
    expect((await it.state()).sending?.ticket).toBeUndefined();
  });

  it('that another hook traded first leaves its pass, and the next ticket', async () => {
    const it = await started();
    const take = it.server.fetch.getMockImplementation();
    it.server.fetch.mockImplementationOnce(async (...args) => {
      await it.send();
      it.server.trade = { status: 401 };
      return take!(...args);
    });
    await it.answer(A, ON);
    expect((await it.state()).sending?.pass).toEqual(PASS);
    expect((await it.state()).failures.count).toBe(0);
  });

  it('that arrives during a trade is kept', async () => {
    const it = await started();
    const take = it.server.fetch.getMockImplementation();
    it.server.fetch.mockImplementationOnce(async (...args) => {
      it.server.trade = new Error('offline');
      await it.answer(A, { ...ON, ticket: 'ticket-2' });
      it.server.trade = { status: 200, pass: PASS };
      return take!(...args);
    });
    await it.answer(A, ON);
    expect((await it.state()).sending).toMatchObject({
      pass: PASS,
      ticket: { ticket: 'ticket-2' },
    });
  });
});

describe('a session with nothing to send with', () => {
  /** Claude asks the instance again. */
  const again = expect.stringContaining('server_sharing') as string;

  it('has Claude ask again once its pass ran out, at most hourly', async () => {
    const it = await started();
    await it.answer(A, ON);
    expect(await it.prompt()).toEqual([null]);
    it.later(8 * 24 * 60 * 60 * 1000);
    expect(await it.prompt()).toEqual([again]);
    // Claude's call brought nothing.
    await it.stop('2');
    it.later(ASK_AGAIN_MS - 1);
    expect(await it.prompt()).toEqual([null]);
    it.later(1);
    expect(await it.prompt()).toEqual([again]);
    it.server.trade = {
      status: 200,
      pass: { ...PASS, expiresAt: '2026-12-31T00:00:00.000Z' },
    };
    await it.answer(A, ON);
    await it.send();
    expect(it.sent()).toEqual([['one']]);
  });

  it('is left alone while it is saved elsewhere or nowhere', async () => {
    const it = await started({}, [A, B]);
    await it.answer(A, { sharing: 'off', level: 'session' });
    await it.answer(B, ON);
    expect(await it.prompt()).toEqual([null, null]);
    // Two are on: neither has it.
    await it.answer(A, ON);
    it.later(TICKET_MS);
    await it.prompt();
    expect((await it.state()).sending?.askedAt).toBeUndefined();
  });

  it("has nothing more told while Claude is on it, or by what isn't the person's", async () => {
    const it = await started();
    await it.answer(A, ON);
    it.later(8 * 24 * 60 * 60 * 1000);
    expect(
      await it.prompt('<task-notification>done</task-notification>'),
    ).toEqual([null]);
    await it.start('resume');
    expect(await it.prompt()).toEqual([null]);
  });

  it("isn't one with a key of the person's own", async () => {
    const it = await started({
      CLAUDE_PLUGIN_OPTION_SHARE_TRANSCRIPTS: 'true',
      CLAUDE_PLUGIN_OPTION_TRANSCRIPT_PROJECTS: '["/home/ann/work"]',
      CLAUDE_PLUGIN_OPTION_MCP_KEY: 'key-1',
    });
    await it.answer(A, ON);
    it.later(TICKET_MS);
    expect(await it.prompt()).toEqual([null]);
  });
});

describe('a network that refuses the instance', () => {
  it('has Claude report it once a session, and help where it is told to', async () => {
    const it = await started(CLOUD);
    it.server.trade = refusal(403);
    const report = await it.answer(A, ON);
    expect(report).toContain(names.host);
    expect(report).toContain('`blocked`');
    expect(await it.prompt()).toEqual([null]);
    expect(
      await it.answer(A, { ...ON, tell: true }, { tool_input: BLOCKED }),
    ).toBe(filled(TEMPLATES.sharingBlockedHelp, names));
    expect(await it.answer(A, ON, { tool_input: BLOCKED })).toBeNull();
    // The network was opened within the ticket's ten minutes.
    it.server.trade = { status: 200, pass: PASS };
    await it.send();
    expect(it.sent()).toEqual([['one']]);
    expect((await it.state()).sending?.blocked).toBeUndefined();
  });

  it('brings the help to whoever chose to save it here, though told before', async () => {
    const it = await started(CLOUD);
    it.server.trade = refusal(403);
    await it.choose(A, ON);
    expect(await it.answer(A, ON, { tool_input: BLOCKED })).toBe(
      filled(TEMPLATES.sharingBlockedHelp, names),
    );
  });

  it.each<[string, Instance[], (it: SendingSession) => Promise<unknown>]>([
    ['not to save it', [A], (it) => it.choose(A, OFF)],
    [
      'another instance',
      [A, B],
      async (it) => {
        await it.choose(A, OFF);
        await it.choose(B, ON);
      },
    ],
  ])('brings no help to whoever chose %s', async (_, instances, choose) => {
    const it = await started(CLOUD, instances);
    it.server.trade = refusal(403);
    await choose(it);
    expect(await it.answer(A, OFF, { tool_input: BLOCKED })).toBeNull();
  });

  it("is reported at the person's next message when the trade came later", async () => {
    const it = await started(CLOUD);
    it.server.trade = new TypeError('fetch failed');
    await it.answer(A, ON);
    it.server.trade = refusal(403);
    await it.send();
    expect(await it.prompt()).toEqual([
      expect.stringContaining('`blocked`') as string,
    ]);
  });

  it.each<[string, HookEnv, number]>([
    ["on the person's own computer", {}, 403],
    [
      'where nobody is there',
      { ...CLOUD, CLAUDE_CODE_SESSION_ATTENDED: '0' },
      403,
    ],
    ['when the proxy only failed', CLOUD, 502],
  ])('is not reported %s', async (_, env, status) => {
    const it = await started(env);
    it.server.trade = refusal(status);
    expect(await it.answer(A, ON)).toBeNull();
    expect(await it.prompt()).toEqual([null]);
  });

  it('is not reported to a subagent, but after it', async () => {
    const it = await started(CLOUD);
    it.server.trade = refusal(403);
    expect(await it.answer(A, ON, { agent_id: AGENT_ID })).toBeNull();
    expect(await it.prompt()).toEqual([
      expect.stringContaining('`blocked`') as string,
    ]);
    expect(
      await it.answer(
        A,
        { ...ON, tell: true },
        { agent_id: AGENT_ID, tool_input: BLOCKED },
      ),
    ).toBeNull();
  });
});
