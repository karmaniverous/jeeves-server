/**
 * `hasTraversalSegment`: a `..` segment between either separator, and nothing else.
 */

import { expect, it } from 'vitest';

import { hasTraversalSegment } from './pathTraversal.js';

it.each([
  ['/j/a/../b', true],
  ['/j/a\\..\\b', true],
  ['..', true],
  ['/j/a..b/c', false],
  ['/j/.hidden/x', false],
])('%s -> %s', (p, expected) => {
  expect(hasTraversalSegment(p)).toBe(expected);
});
