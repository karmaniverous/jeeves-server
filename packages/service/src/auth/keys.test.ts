import { describe, expect, it } from 'vitest';

import { _pathMatchesScopes as pathMatchesScopes } from './keys.js';

describe('pathMatchesScopes', () => {
  it(
    'explicit deny overrides named allow',
    {
      meta: {
        harm: 'access',
        catches: 'A denied folder is open because a wider rule allows it.',
      },
    },
    () => {
      expect(
        pathMatchesScopes('/d/repos/secret/code.ts', {
          allow: ['/d/repos/**'],
          deny: [],
          explicitAllow: [],
          explicitDeny: ['/d/repos/secret/**'],
        }),
      ).toBe(false);
    },
  );
});
