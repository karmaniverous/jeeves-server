import { describe, expect, it } from 'vitest';

import {
  renderSignInRejectedPage,
  type SignInRejectedPageOptions,
} from './signInRejectedPage.js';

const render = (overrides: Partial<SignInRejectedPageOptions> = {}): string =>
  renderSignInRejectedPage({
    email: 'bob@example.com',
    reason: 'not_insider',
    returnTo: '/browse/j/a.md',
    authModes: ['google'],
    branding: { name: 'Acme Docs', emoji: 'A' },
    ...overrides,
  });

describe('renderSignInRejectedPage', () => {
  it(
    'escapes a hostile returnTo in both links',
    {
      meta: {
        harm: 'access',
        catches: 'A sign-in link can carry a script that runs on the page.',
      },
    },
    () => {
      const html = render({
        authModes: ['google', 'email'],
        returnTo: '/x"><script>',
      });
      expect(html).not.toContain('"><script>');
    },
  );
});
