/**
 * The browse type filter's one normalisation rule.
 */

import { describe, expect, it } from 'vitest';

import { normalBrowseType } from './browseSchemas.js';

describe('normalBrowseType', () => {
  it.each([
    ['md', '.md'],
    [' MD ', '.md'],
    ['.Md', '.md'],
    ['files', 'files'],
    ['FOLDERS', 'folders'],
    ['  ', ''],
  ])('reads %j as %j', (raw, expected) => {
    expect(normalBrowseType(raw)).toBe(expected);
  });
});
