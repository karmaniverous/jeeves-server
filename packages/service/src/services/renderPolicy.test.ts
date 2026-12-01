/**
 * Render policies: who gets which, and the jar's security arguments under
 * each (the restricted policy names no local folder, on either platform's
 * list separator).
 */

import { describe, expect, it } from 'vitest';

import type { NormalizedScopes } from '../config/types.js';
import { jarSecurityArgs, renderPolicyOfScopes } from './renderPolicy.js';

const scopes: NormalizedScopes = {
  allow: ['/j/**'],
  deny: [],
  explicitAllow: [],
  explicitDeny: [],
};

describe('renderPolicyOfScopes', () => {
  it('leaves unscoped callers unrestricted and restricts any scope', () => {
    expect(renderPolicyOfScopes([])).toBe('unrestricted');
    expect(renderPolicyOfScopes([scopes])).toBe('restricted');
    expect(renderPolicyOfScopes([scopes, scopes])).toBe('restricted');
  });
});

describe('jarSecurityArgs', () => {
  it('runs unrestricted renders UNSECURE, as before 3.17', () => {
    expect(jarSecurityArgs('unrestricted')).toEqual([
      '-DPLANTUML_SECURITY_PROFILE=UNSECURE',
    ]);
  });

  it.each([';', ':'])(
    'runs restricted renders INTERNET with both lists set to "%s" alone',
    (delimiter) => {
      expect(jarSecurityArgs('restricted', delimiter)).toEqual([
        '-DPLANTUML_SECURITY_PROFILE=INTERNET',
        `-Dplantuml.include.path=${delimiter}`,
        `-Dplantuml.allowlist.path=${delimiter}`,
      ]);
    },
  );
});
