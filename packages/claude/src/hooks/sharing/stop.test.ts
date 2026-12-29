import { afterEach, describe, expect, it } from 'vitest';

import {
  A,
  B,
  type Says,
  type SharingSession,
  sharingSession,
} from '../../test/sharingSession.js';
import { check } from '../../test/sharingTexts.js';

const ON: Says = { sharing: 'on', level: 'person' };

let session: SharingSession | undefined;
afterEach(async () => {
  await session?.remove();
  session = undefined;
});

const open = async (...args: Parameters<typeof sharingSession>) => {
  session = await sharingSession(...args);
  return session;
};

/** Started, on a person's computer. */
const started = async (...args: Parameters<typeof sharingSession>) => {
  const it = await open(...args);
  await it.start();
  return it;
};

describe('the end of a turn', () => {
  it(
    'is held once for the checks, by one plugin alone',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'When Claude skips the check, the turn ends without a reminder and the session is never saved.',
      },
    },
    async () => {
      const it = await started([A, B]);
      await it.answer(A, ON);
      expect(await it.stop('1')).toEqual([check(B), null]);
      expect(await it.stop('1', true)).toEqual([null, null]);
      expect(await it.stop('2')).toEqual([null, null]);
    },
  );
});
