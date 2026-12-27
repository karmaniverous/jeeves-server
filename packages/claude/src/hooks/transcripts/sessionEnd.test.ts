import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { hookInputs } from '../../test/hookInputs.js';
import { stateOf } from '../../test/hookPlugin.js';
import {
  removePlugins,
  run,
  said,
  setUp,
  SHARING,
} from '../../test/transcriptHooks.js';
import { sessionEndBudget } from './hooks.js';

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
