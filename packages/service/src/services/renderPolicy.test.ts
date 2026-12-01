/**
 * The jar's security arguments under each render policy (the restricted
 * policy names no local folder, on either platform's list separator).
 * Who gets which policy is in `requestRenderPolicy.test.ts`.
 */

import { describe, expect, it } from 'vitest';

import { jarSecurityArgs } from './renderPolicy.js';

describe('jarSecurityArgs', () => {
  it('runs unrestricted renders UNSECURE, as before 3.17', () => {
    expect(jarSecurityArgs('unrestricted')).toEqual([
      '-DPLANTUML_SECURITY_PROFILE=UNSECURE',
    ]);
  });

  it.each([';', ':'])(
    'runs restricted renders INTERNET with both lists set to "%s" twice',
    (delimiter) => {
      expect(jarSecurityArgs('restricted', delimiter)).toEqual([
        '-DPLANTUML_SECURITY_PROFILE=INTERNET',
        `-Dplantuml.include.path=${delimiter}${delimiter}`,
        `-Dplantuml.allowlist.path=${delimiter}${delimiter}`,
      ]);
    },
  );
});
