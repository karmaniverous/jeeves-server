import { describe, expect, it } from 'vitest';

import { renderSignInPage } from './signInPage.js';

describe('renderSignInPage', () => {
  it(
    'escapes HTML entities in the URL to prevent XSS',
    {
      meta: {
        harm: 'access',
        catches: 'An address can carry a script that runs on the sign-in page.',
      },
    },
    () => {
      const html = renderSignInPage('/browse/<script>alert(1)</script>', [
        'google',
      ]);
      expect(html).not.toContain('<script>alert');
      expect(html).toContain('&lt;script&gt;');
    },
  );
});
