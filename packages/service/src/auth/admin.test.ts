/**
 * The admin rule (Decision 12, Decision 74): no scopes configured, never
 * the `_internal` machine key, never an identity whose scopes are unknown.
 */

import { describe, expect, it } from 'vitest';

import { INTERNAL_KEY_NAME } from '../config/types.js';
import { scopes } from '../testing/authFixture.js';
import { isAdminIdentity, isAdminScopes } from './admin.js';
import type { Identity, IdentityKind } from './credentials.js';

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

describe('isAdminIdentity', () => {
  const identity = (
    kind: IdentityKind,
    scopeCount: number,
    name = 'alice@example.com',
  ): Identity => ({
    kind,
    name,
    seed: 'seed',
    scopes: Array.from({ length: scopeCount }, () => scopes(['/**'])),
  });

  it.each([
    ['an unscoped session', identity('session', 0), true],
    ['an unscoped machine key', identity('machineKey', 0, 'primary'), true],
    [
      'the _internal machine key',
      identity('machineKey', 0, INTERNAL_KEY_NAME),
      false,
    ],
    ['a scoped session', identity('session', 1), false],
    // Never an admin, even if its list were empty (Decision 38).
    ['an MCP key', identity('mcpKey', 0), false],
    ['an MCP key with the fence', identity('mcpKey', 1), false],
  ])('%s: %s', (_who, given, expected) => {
    expect(isAdminIdentity(given)).toBe(expected);
  });
});
