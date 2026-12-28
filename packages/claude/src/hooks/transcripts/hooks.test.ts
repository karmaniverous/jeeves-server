import { appendFile, stat } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';

import { afterEach, describe, expect, it } from 'vitest';

import { hookInputs } from '../../test/hookInputs.js';
import { INSTANCE, stateOf, VERSION } from '../../test/hookPlugin.js';
import { claude, text } from '../../test/logRows.js';
import {
  removePlugins,
  run,
  said,
  setUp,
  SHARING,
  TOOL_CALL,
} from '../../test/transcriptHooks.js';

afterEach(removePlugins);

describe('stop and pre-compact', () => {
  it('send the complete new lines once, with the key, and move acked', async () => {
    const {
      plugin: p,
      server,
      log,
    } = await setUp([said('one'), TOOL_CALL, said('two')]);
    const size = (await stat(log)).size;
    const half = said('half');
    await appendFile(log, half.slice(0, 9));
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
          endOffset: size,
          lines: [said('one'), said('two')],
          part: null,
          keyVia: 'local',
          client: { name: INSTANCE.plugin, version: VERSION },
          final: false,
        },
      },
    ]);
    expect((await stateOf(p)).logs).toEqual({
      main: { path: log, acked: size },
    });
    await appendFile(log, `${half.slice(9)}\n`);
    await run(p, server, 'pre-compact', hookInputs.stop, {
      hook_event_name: 'PreCompact',
      transcript_path: log,
    });
    expect(server.posts[1].chunk).toMatchObject({
      offset: size,
      endOffset: size + half.length + 1,
      lines: [half],
    });
    await run(p, server, 'stop', hookInputs.stop, { transcript_path: log });
    expect(server.posts).toHaveLength(2);
  });

  it("wait for the turn's last reply, which Claude Code can still be writing", async () => {
    const { plugin: p, server, log } = await setUp([said('one')]);
    const sending = run(p, server, 'stop', hookInputs.stop, {
      transcript_path: log,
      last_assistant_message: 'Done.',
    });
    await sleep(300);
    expect(server.posts).toEqual([]);
    const reply = JSON.stringify(claude([text('Done.')]));
    await appendFile(log, `${reply}\n`);
    await sending;
    expect(server.posts.map(({ chunk }) => chunk.lines)).toEqual([
      [said('one'), reply],
    ]);
  });

  it('pass over what is no conversation, for good', async () => {
    const { plugin: p, server, log } = await setUp([TOOL_CALL]);
    await run(p, server, 'stop', hookInputs.stop, { transcript_path: log });
    expect(server.posts).toEqual([]);
    expect((await stateOf(p)).logs.main.acked).toBe((await stat(log)).size);
  });

  it('send nothing while sharing is off or the project is not listed', async () => {
    const { plugin: p, server, log } = await setUp([said('one')]);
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

  it.each([undefined, 'on' as const])(
    'count a failure and keep the offset when the route did not match (sharing: %s)',
    async (sharing) => {
      const { plugin: p, server, log } = await setUp([said('one')]);
      server.answers = [{ status: 200, matched: null, sharing }];
      await run(p, server, 'stop', hookInputs.stop, { transcript_path: log });
      const state = await stateOf(p);
      expect(state.logs.main.acked).toBe(0);
      expect(state.failures).toMatchObject({
        count: 1,
        sinceNotice: 1,
        lastStatus: 'unmatched',
      });
    },
  );

  it('count a missing key locally and send nothing', async () => {
    const { plugin: p, server, log } = await setUp([said('one')]);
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
    const { plugin: p, server, log } = await setUp([said('one')]);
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
    const { plugin: p, server, log } = await setUp([said('one')]);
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
