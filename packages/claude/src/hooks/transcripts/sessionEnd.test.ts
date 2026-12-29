import { afterEach, describe, expect, it } from 'vitest';

import { hookInputs } from '../../test/hookInputs.js';
import { stateOf } from '../../test/hookPlugin.js';
import { removePlugins, run, said, setUp } from '../../test/transcriptHooks.js';

afterEach(removePlugins);

describe('session-end', () => {
  it(
    'records the end and sends the rest, its last chunk final',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'The rest of a conversation is not sent when the session ends.',
      },
    },
    async () => {
      const {
        plugin: p,
        server,
        log,
      } = await setUp([said('x'.repeat(600_000)), said('y'.repeat(600_000))]);
      await run(p, server, 'session-end', hookInputs.sessionEnd, {
        transcript_path: log,
      });
      expect(server.posts.map(({ chunk }) => chunk.final)).toEqual([
        false,
        true,
      ]);
      expect((await stateOf(p)).endedAt).toBeDefined();
    },
  );
});
