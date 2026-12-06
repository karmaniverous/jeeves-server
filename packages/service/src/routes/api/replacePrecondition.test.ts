// @vitest-environment node
/**
 * The replace precondition on its own (Decision 96): a header that isn't one entity tag, such as one sent as several values, is a 400 like any malformed `If-Match`.
 */

import { expect, it } from 'vitest';

import { replacePrecondition } from './replacePrecondition.js';

const SHA = 'ab'.repeat(32);

it('takes one quoted or bare hash, and refuses a header of several values', () => {
  expect(replacePrecondition({ replace: '1' }, `"${SHA}"`)).toBe(SHA);
  expect(() => replacePrecondition({ replace: '1' }, [SHA, SHA])).toThrow(
    /If-Match must be the sha256/,
  );
});
