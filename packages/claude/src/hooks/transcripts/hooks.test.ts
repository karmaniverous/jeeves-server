import { appendFile, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { type EventServer, eventServer } from '../../test/eventServer.js';
import { AGENT_ID, hookInputs, stdinOf } from '../../test/hookInputs.js';
import {
  hookRun,
  INSTANCE,
  stateOf,
  type TempPlugin,
  tempPlugin,
  VERSION,
} from '../../test/hookPlugin.js';
import { runHook } from '../run.js';
import type { HookEnv } from '../settings.js';
import { sessionEndBudget } from './hooks.js';

let plugin: TempPlugin | undefined;
afterEach(async () => {
  await plugin?.remove();
  plugin = undefined;
});

/** Sharing on for the recorded session's folder, with a key. */
const SHARING: HookEnv = {
  CLAUDE_PLUGIN_OPTION_SHARE_TRANSCRIPTS: 'true',
  CLAUDE_PLUGIN_OPTION_TRANSCRIPT_PROJECTS: '["/home/ann/work"]',
  CLAUDE_PLUGIN_OPTION_MCP_KEY: 'key-1',
};

/** A plugin, a fake `/event`, and the session's log with these lines. */
const setUp = async (lines: string[]) => {
  plugin = await tempPlugin();
  const server = eventServer();
  await mkdir(plugin.home, { recursive: true });
  const log = join(plugin.home, 'main.jsonl');
  const agentLog = join(plugin.home, 'agent.jsonl');
  await writeFile(log, lines.map((l) => `${l}\n`).join(''));
  return { plugin, server, log, agentLog };
};

/** Runs a hook with the session's log at `log`. */
const run = (
  p: TempPlugin,
  server: EventServer,
  event: string,
  input: object,
  changes: Record<string, unknown>,
  env: HookEnv = SHARING,
) =>
  runHook(
    event,
    hookRun(p, stdinOf(input, changes), { env, fetch: server.fetch }),
  );

describe('stop and pre-compact', () => {
  it('send the complete new lines once, with the key, and move acked', async () => {
    const { plugin: p, server, log } = await setUp(['{"a":1}', '{"b":2}']);
    await appendFile(log, '{"half":');
    expect(
      await run(p, server, 'stop', hookInputs.stop, { transcript_path: log }),
    ).toBeNull();
    expect(server.posts).toEqual([
      {
        key: 'key-1',
        chunk: {
          type: 'jeeves.claude.transcript',
          v: 1,
          sessionId: hookInputs.stop.session_id,
          agentId: null,
          participant: null,
          cwd: '/home/ann/work',
          offset: 0,
          endOffset: 16,
          lines: ['{"a":1}', '{"b":2}'],
          part: null,
          keyVia: 'local',
          client: { name: INSTANCE.plugin, version: VERSION },
          final: false,
        },
      },
    ]);
    expect((await stateOf(p)).logs).toEqual({ main: { path: log, acked: 16 } });
    await appendFile(log, '1}\n');
    await run(p, server, 'pre-compact', hookInputs.stop, {
      hook_event_name: 'PreCompact',
      transcript_path: log,
    });
    expect(server.posts[1].chunk).toMatchObject({
      offset: 16,
      endOffset: 27,
      lines: ['{"half":1}'],
    });
    await run(p, server, 'stop', hookInputs.stop, { transcript_path: log });
    expect(server.posts).toHaveLength(2);
  });

  it('send nothing while sharing is off or the project is not listed', async () => {
    const { plugin: p, server, log } = await setUp(['{"a":1}']);
    await run(
      p,
      server,
      'stop',
      hookInputs.stop,
      { transcript_path: log },
      {
        ...SHARING,
        CLAUDE_PLUGIN_OPTION_TRANSCRIPT_PROJECTS: '["/elsewhere"]',
      },
    );
    expect(server.posts).toEqual([]);
    expect((await stateOf(p)).share).toBe(false);
  });

  it('count a failure and keep the offset when the route did not match', async () => {
    const { plugin: p, server, log } = await setUp(['{"a":1}']);
    server.answers = [{ status: 200, matched: null }];
    await run(p, server, 'stop', hookInputs.stop, { transcript_path: log });
    const state = await stateOf(p);
    expect(state.logs.main.acked).toBe(0);
    expect(state.failures).toMatchObject({
      count: 1,
      sinceNotice: 1,
      lastStatus: 'unmatched',
    });
  });

  it('count a missing key locally and send nothing', async () => {
    const { plugin: p, server, log } = await setUp(['{"a":1}']);
    const env = { ...SHARING };
    delete env.CLAUDE_PLUGIN_OPTION_MCP_KEY;
    await run(
      p,
      server,
      'stop',
      hookInputs.stop,
      { transcript_path: log },
      env,
    );
    expect(server.posts).toEqual([]);
    expect((await stateOf(p)).failures.lastStatus).toBe('noKey');
  });

  it('name no participant locally', async () => {
    const { plugin: p, server, log } = await setUp(['{"a":1}']);
    await run(
      p,
      server,
      'stop',
      hookInputs.stop,
      { transcript_path: log },
      {
        ...SHARING,
        CLAUDE_CODE_USER_EMAIL: 'ann@example.com',
      },
    );
    expect(server.posts[0].chunk.participant).toBeNull();
  });

  it('send no key in a cloud session, and name the participant', async () => {
    const { plugin: p, server, log } = await setUp(['{"a":1}']);
    await run(
      p,
      server,
      'stop',
      hookInputs.stop,
      { transcript_path: log },
      {
        CLAUDE_CODE_REMOTE: 'true',
        JEEVES_SHARE_TRANSCRIPTS: 'true',
        JEEVES_TRANSCRIPT_PROJECTS: '/home/ann',
        CLAUDE_CODE_USER_EMAIL: 'ann@example.com',
      },
    );
    expect(server.posts[0].key).toBeUndefined();
    expect(server.posts[0].chunk).toMatchObject({
      participant: 'ann@example.com',
      keyVia: 'networkSecret',
    });
  });
});

describe('subagent-stop', () => {
  it("sends the subagent's own log under its id", async () => {
    const { plugin: p, server, agentLog } = await setUp([]);
    await writeFile(agentLog, '{"s":1}\n');
    await run(p, server, 'subagent-stop', hookInputs.subagentStop, {
      agent_transcript_path: agentLog,
    });
    expect(server.posts[0].chunk).toMatchObject({
      agentId: AGENT_ID,
      lines: ['{"s":1}'],
    });
    expect((await stateOf(p)).logs[AGENT_ID]).toEqual({
      path: agentLog,
      acked: 8,
    });
  });

  it.each([
    ['an internal agent', { agent_type: '' }],
    ['no agent id', { agent_id: undefined }],
    ['no agent type', { agent_type: undefined }],
  ])('skips %s', async (_, changes) => {
    const { plugin: p, server, agentLog } = await setUp([]);
    await writeFile(agentLog, '{"s":1}\n');
    await run(p, server, 'subagent-stop', hookInputs.subagentStop, {
      agent_transcript_path: agentLog,
      ...changes,
    });
    expect(server.posts).toEqual([]);
  });
});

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
