/**
 * `errorText`: an `Error`'s message, anything else as a string.
 */

import { describe, expect, it } from 'vitest';

import { errorText } from './errorText.js';

describe('errorText', () => {
  it.each([
    [new Error('boom'), 'boom'],
    ['plain', 'plain'],
    [42, '42'],
  ])('gives %s as %s', (thrown, text) => {
    expect(errorText(thrown)).toBe(text);
  });
});
