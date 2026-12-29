import { appendFile, stat } from 'node:fs/promises';

import { afterEach, describe, expect, it } from 'vitest';

import { hookInputs } from '../../test/hookInputs.js';
import { INSTANCE, stateOf, VERSION } from '../../test/hookPlugin.js';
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
  it(
    'send the complete new lines once, with the key, and move acked',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'The hooks send nothing at the end of a turn, or the same lines again and again.',
      },
    },
    async () => {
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
    },
  );

  it(
    'send nothing while sharing is off or the project is not listed',
    {
      meta: {
        harm: 'access',
        catches:
          'Conversations are sent from a folder that the person did not list.',
      },
    },
    async () => {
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
    },
  );

  it.each([undefined, 'on' as const])(
    'count a failure and keep the offset when the route did not match (sharing: %s)',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'Lines that the server did not file count as sent, so they are never sent again.',
      },
    },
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
});
