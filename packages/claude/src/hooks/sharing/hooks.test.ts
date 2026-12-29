import { afterEach, describe, expect, it } from 'vitest';

import {
  A,
  B,
  type SharingSession,
  sharingSession,
} from '../../test/sharingSession.js';
import { check, standing } from '../../test/sharingTexts.js';

let session: SharingSession | undefined;
afterEach(async () => {
  await session?.remove();
  session = undefined;
});

const open = async (...args: Parameters<typeof sharingSession>) => {
  session = await sharingSession(...args);
  return session;
};

describe('the start of a session', () => {
  it(
    'has Claude ask every instance about this session',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'A session starts without asking where it is to be saved, so it is never saved and nobody hears of it.',
      },
    },
    async () => {
      const it = await open([A, B]);
      const text = await it.start();
      for (const at of [A, B])
        expect(text).toContain(`${standing(at)}\n\n${check(at)}`);
      expect(await it.file()).toMatchObject({
        instances: {
          [A.plugin]: { name: A.displayName, always: false },
          [B.plugin]: { name: B.displayName, always: false },
        },
        chosen: null,
      });
    },
  );
});
