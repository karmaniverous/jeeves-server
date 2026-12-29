import { describe, expect, it } from 'vitest';

import { type ConsentPageInput, renderConsentPage } from './consentPage.js';

const input: ConsentPageInput = {
  requestId: 'req-1',
  clientName: 'Claude',
  redirectUri: 'https://claude.ai/api/mcp/auth_callback',
  resourceUrl: 'https://docs.example.com/mcp',
  insider: 'ann@example.com',
  unscoped: false,
  maxPermission: 'destructive',
};

describe('renderConsentPage', () => {
  it(
    'escapes what the client and the request supply',
    {
      meta: {
        harm: 'access',
        catches:
          "An app's name can carry a script that runs on the consent page and presses Allow.",
      },
    },
    () => {
      const html = renderConsentPage({
        ...input,
        clientName: '<script>x</script>',
        requestId: '"><b>',
      });
      expect(html).not.toContain('<script>x');
      expect(html).not.toContain('"><b>');
      expect(html).toContain('&lt;script&gt;x&lt;/script&gt;');
    },
  );
});
