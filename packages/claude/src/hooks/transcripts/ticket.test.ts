import { describe, expect, it } from 'vitest';

import { PASS_PATH } from '../../contracts/pass.js';
import { PASS } from '../../test/eventServer.js';
import { SESSION_ID } from '../../test/hookInputs.js';
import { A } from '../../test/sharingSession.js';
import { ON, started } from '../../test/startedSession.js';

describe('a ticket', () => {
  it(
    'is traded for the pass at once, which only its user can read',
    {
      meta: {
        harm: 'secrets',
        catches:
          'The pass is saved in a file that other users of the computer can read.',
      },
    },
    async () => {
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
    },
  );
});
