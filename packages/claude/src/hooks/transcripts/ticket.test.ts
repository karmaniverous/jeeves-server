import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { PASS_PATH } from '../../contracts/pass.js';
import { PASS } from '../../test/eventServer.js';
import { SESSION_ID } from '../../test/hookInputs.js';
import { A, B } from '../../test/sharingSession.js';
import { ON, refusal, started } from '../../test/startedSession.js';
import { ASK_AGAIN_MS, TICKET_MS } from './ticket.js';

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

  it('that is refused is no failure where a key sends', async () => {
    const it = await started({
      CLAUDE_CODE_REMOTE: '1',
      JEEVES_SHARE_TRANSCRIPTS: 'true',
      JEEVES_TRANSCRIPT_PROJECTS: '/home/ann/work',
    });
    it.server.trade = { status: 401 };
    await it.answer(A, ON);
    expect(it.server.tickets).toHaveLength(1);
    expect((await it.state()).failures.count).toBe(0);
  });

  it.each([401, 500])(
    'that fails with %i is no failure while an earlier pass is good',
    async (status) => {
      const it = await started();
      await it.answer(A, ON);
      it.server.trade = { status };
      await it.answer(A, { ...ON, ticket: 'ticket-2' });
      expect(it.server.tickets).toHaveLength(2);
      expect((await it.state()).failures.count).toBe(0);
    },
  );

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
