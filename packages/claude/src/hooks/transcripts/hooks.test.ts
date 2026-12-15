import { appendFile, writeFile } from 'node:fs/promises';

import { afterEach, describe, expect, it } from 'vitest';

import { AGENT_ID, hookInputs } from '../../test/hookInputs.js';
import { INSTANCE, stateOf, VERSION } from '../../test/hookPlugin.js';
import {
  removePlugins,
  run,
  setUp,
  SHARING,
} from '../../test/transcriptHooks.js';

afterEach(removePlugins);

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
