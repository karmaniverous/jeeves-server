import { describe, expect, it } from 'vitest';

import { user } from '../../test/logRows.js';
import type { LogLine } from './logTail.js';
import { saidIn } from './said.js';

/** Lines one byte apart. */
const lines = (...texts: string[]): LogLine[] =>
  texts.map((line, i) => ({ text: line, start: i, end: i + 1 }));

describe('saidIn', () => {
  it(
    'leaves out rows from before a time',
    {
      meta: {
        harm: 'access',
        catches:
          'What was said before the person agreed to saving is sent as well.',
      },
    },
    () => {
      const at = (timestamp: string) =>
        JSON.stringify(user('a', { timestamp }));
      const [before, on, none] = lines(
        at('2026-12-15T00:59:59.999+01:00'),
        at('2026-12-15T00:00:00.000Z'),
        JSON.stringify(user('a')),
      );
      expect(
        saidIn([before, on, none], [], '2026-12-15T00:00:00.000Z'),
      ).toEqual([on, none]);
    },
  );
});
