/**
 * The message of an operation that stopped part-way (Decision 55): what was done, how many entries are left, the first ten of them by browse path and how many more.
 */

import { describe, expect, it } from 'vitest';

import { incompleteMessage } from './pathOperationOutcome.js';

describe('incompleteMessage', () => {
  it('names one entry left', () => {
    expect(incompleteMessage('Done.', ['/j/a'])).toBe(
      'Done. 1 entry is left: /j/a.',
    );
  });

  it('names the first ten of more and counts the rest', () => {
    const left = Array.from({ length: 12 }, (_, i) => `/j/${String(i)}`);
    expect(incompleteMessage('Done.', left)).toBe(
      `Done. 12 entries are left: ${left.slice(0, 10).join(', ')} and 2 more.`,
    );
  });
});
