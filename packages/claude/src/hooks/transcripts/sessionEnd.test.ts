import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { sessionSharing } from '../../contracts/fixtures/index.js';
import { hookInputs, SESSION_ID, stdinOf } from '../../test/hookInputs.js';
import { hookRun, stateOf, tempPlugin } from '../../test/hookPlugin.js';
import { sendingSession } from '../../test/sendingSession.js';
import { A, B } from '../../test/sharingSession.js';
import {
  removePlugins,
  run,
  said,
  setUp,
  SHARING,
} from '../../test/transcriptHooks.js';
import { hookContext } from '../context.js';
import { SEND_BUDGET_MS, sessionEndBudget, ship } from './hooks.js';

afterEach(removePlugins);

describe('session-end', () => {
  it('records the end and sends the rest, its last chunk final', async () => {
    const {
      plugin: p,
      server,
      log,
    } = await setUp([said('x'.repeat(600_000)), said('y'.repeat(600_000))]);
    await run(p, server, 'session-end', hookInputs.sessionEnd, {
      transcript_path: log,
    });
    expect(server.posts.map(({ chunk }) => chunk.final)).toEqual([false, true]);
    expect((await stateOf(p)).endedAt).toBeDefined();
  });

  it('only records the end of a session that does not share', async () => {
    const { plugin: p, server, log } = await setUp([said('one')]);
    await run(
      p,
      server,
      'session-end',
      hookInputs.sessionEnd,
      {
        transcript_path: log,
      },
      {},
    );
    expect(server.posts).toEqual([]);
    expect((await stateOf(p)).endedAt).toBeDefined();
  });

  it('stops at its budget', async () => {
    const { plugin: p, server, log } = await setUp([said('one')]);
    await run(
      p,
      server,
      'session-end',
      hookInputs.sessionEnd,
      {
        transcript_path: log,
      },
      { ...SHARING, CLAUDE_CODE_SESSIONEND_HOOKS_TIMEOUT_MS: '1' },
    );
    expect(server.posts).toEqual([]);
  });

  it('waits for a busy lock no longer than its budget', async () => {
    const { plugin: p, server, log } = await setUp([said('one')]);
    await mkdir(p.stateDir, { recursive: true });
    await writeFile(
      join(p.stateDir, `${hookInputs.sessionEnd.session_id}.lock`),
      'someone',
    );
    const start = Date.now();
    await run(
      p,
      server,
      'session-end',
      hookInputs.sessionEnd,
      { transcript_path: log },
      // 100 ms to send, after the margin.
      { ...SHARING, CLAUDE_CODE_SESSIONEND_HOOKS_TIMEOUT_MS: '400' },
    );
    expect(Date.now() - start).toBeLessThan(700);
    expect(server.posts).toEqual([]);
  });
});

describe('a deadline', () => {
  it('bounds the wait for a busy state in a session that another instance has', async () => {
    const p = await tempPlugin({ instance: A });
    const sessions = join(p.home, '.claude', 'jeeves', 'sessions');
    await mkdir(sessions, { recursive: true });
    await writeFile(
      join(sessions, `${SESSION_ID}.json`),
      JSON.stringify({ ...sessionSharing.valid.file, chosen: B.plugin }),
    );
    await mkdir(p.stateDir, { recursive: true });
    await writeFile(join(p.stateDir, `${SESSION_ID}.lock`), 'someone');
    const context = await hookContext(hookRun(p, stdinOf(hookInputs.stop)));
    const start = Date.now();
    await ship(context!, { deadline: start + 100 });
    expect(Date.now() - start).toBeLessThan(700);
    await p.remove();
  });

  it('bounds the wait to note what an answer says', async () => {
    const it = await sendingSession([A], {
      CLAUDE_CODE_SESSIONEND_HOOKS_TIMEOUT_MS: '500',
    });
    await it.start();
    await it.answer(A, { sharing: 'on', level: 'session' });
    await it.say('one');
    it.server.answers = [{ status: 200, sharing: 'off' }];
    await writeFile(
      join(it.jeevesDir, 'sessions', `${SESSION_ID}.lock`),
      'someone',
    );
    const start = Date.now();
    await it.send(A, 'session-end');
    expect(Date.now() - start).toBeLessThan(900);
    expect(it.server.posts).toHaveLength(1);
    await it.remove();
  });

  it('gets a line that takes longer than one turn there in parts', async () => {
    const it = await sendingSession();
    await it.start();
    await it.answer(A, { sharing: 'on', level: 'session' });
    await it.say('x'.repeat(2_500_000));
    const start = Date.now();
    const clock = vi.spyOn(Date, 'now');
    const take = it.server.fetch.getMockImplementation()!;
    it.server.fetch.mockImplementation((...args) => {
      clock.mockReturnValue(start + SEND_BUDGET_MS);
      return take(...args);
    });
    for (let turn = 0; turn < 4; turn++) {
      clock.mockReturnValue(start);
      await it.send();
    }
    clock.mockRestore();
    expect(it.server.posts.map(({ chunk }) => chunk.part)).toEqual([
      { index: 0, of: 3 },
      { index: 1, of: 3 },
      { index: 2, of: 3 },
    ]);
    expect((await it.state()).sending?.part).toBeUndefined();
    await it.remove();
  });

  it('ends a turn before its timeout, and keeps what arrived', async () => {
    const it = await sendingSession();
    await it.start();
    await it.answer(A, { sharing: 'on', level: 'session' });
    await it.say('x'.repeat(600_000), 'y'.repeat(600_000));
    const start = Date.now();
    const clock = vi.spyOn(Date, 'now').mockReturnValue(start);
    const take = it.server.fetch.getMockImplementation();
    it.server.fetch.mockImplementationOnce((...args) => {
      clock.mockReturnValue(start + SEND_BUDGET_MS);
      return take!(...args);
    });
    await it.send();
    clock.mockRestore();
    expect(it.sent()).toHaveLength(1);
    await it.send();
    expect(it.sent()).toEqual([['y'.repeat(600_000)]]);
    await it.remove();
  });
});

describe('sessionEndBudget', () => {
  it.each([
    [undefined, 1200],
    ['5000', 4700],
    ['nonsense', 1200],
    ['-1', 1200],
    ['100', 0],
  ])('reads %s as %d ms to send', (value, budget) => {
    expect(
      sessionEndBudget({ CLAUDE_CODE_SESSIONEND_HOOKS_TIMEOUT_MS: value }),
    ).toBe(budget);
  });
});
