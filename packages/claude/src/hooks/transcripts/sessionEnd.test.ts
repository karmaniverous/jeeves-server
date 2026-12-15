import { appendFile, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { AGENT_ID, hookInputs } from '../../test/hookInputs.js';
import { stateOf } from '../../test/hookPlugin.js';
import {
  removePlugins,
  run,
  setUp,
  SHARING,
} from '../../test/transcriptHooks.js';
import { sessionEndBudget } from './hooks.js';

afterEach(removePlugins);

describe('session-end', () => {
  it('records the end and sends every log, the last chunk of the session final', async () => {
    const { plugin: p, server, log, agentLog } = await setUp(['{"a":1}']);
    await writeFile(agentLog, '{"s":1}\n');
    await run(p, server, 'subagent-stop', hookInputs.subagentStop, {
      agent_transcript_path: agentLog,
      agent_id: AGENT_ID,
    });
    server.answers = [{ status: 500 }];
    await run(p, server, 'subagent-stop', hookInputs.subagentStop, {
      agent_transcript_path: agentLog,
    });
    await appendFile(agentLog, '{"s":2}\n');
    server.answers = [{ status: 200, matched: 'claude-transcript' }];
    server.posts.length = 0;
    await run(p, server, 'session-end', hookInputs.sessionEnd, {
      transcript_path: log,
    });
    expect(
      server.posts.map((post) => [post.chunk.agentId, post.chunk.final]),
    ).toEqual([
      [null, true],
      [AGENT_ID, false],
    ]);
    const state = await stateOf(p);
    expect(state.endedAt).toBeDefined();
    expect(state.logs[AGENT_ID].acked).toBe(16);
  });

  it('only records the end of a session that does not share', async () => {
    const { plugin: p, server, log } = await setUp(['{"a":1}']);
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
    const { plugin: p, server, log } = await setUp(['{"a":1}']);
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
    const { plugin: p, server, log } = await setUp(['{"a":1}']);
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

describe('session-end failing', () => {
  it('stops at the first failed send, counting one failure', async () => {
    const { plugin: p, server, log, agentLog } = await setUp(['{"a":1}']);
    await writeFile(agentLog, '{"s":1}\n');
    server.answers = [{ status: 503 }];
    await run(p, server, 'subagent-stop', hookInputs.subagentStop, {
      agent_transcript_path: agentLog,
      agent_id: AGENT_ID,
    });
    server.posts.length = 0;
    await run(p, server, 'session-end', hookInputs.sessionEnd, {
      transcript_path: log,
    });
    expect(server.posts.map((post) => post.chunk.agentId)).toEqual([null]);
    expect((await stateOf(p)).failures.count).toBe(2);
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
