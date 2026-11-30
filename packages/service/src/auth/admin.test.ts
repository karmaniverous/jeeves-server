/**
 * The admin rule (Decision 12, Decision 74): no scopes configured, never
 * the `_internal` machine key, never an identity whose scopes are unknown.
 */

import { describe, expect, it } from 'vitest';

import { INTERNAL_KEY_NAME } from '../config/types.js';
import { scopes } from '../testing/authFixture.js';
import { isAdminScopes } from './admin.js';

describe('isAdminScopes', () => {
  it.each([
    ['an unscoped insider', null, undefined, true],
    ['an unscoped machine key', null, 'primary', true],
    ['the _internal machine key', null, INTERNAL_KEY_NAME, false],
    ['a scoped identity', scopes(['/r/**']), undefined, false],
    ['a scoped machine key', scopes(['/r/**']), 'primary', false],
    ['an identity of unknown scopes', undefined, undefined, false],
  ])('%s: %s', (_who, given, keyName, expected) => {
    expect(isAdminScopes(given, keyName)).toBe(expected);
  });
});
