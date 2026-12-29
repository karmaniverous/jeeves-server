/**
 * Framing refusal end to end (Decision 79, row T10f): every HTML page of the web UI (the SPA shell, the sign-in page, the magic-link pages, the OAuth callback page, the shell served from `/app/`) carries `frame-ancestors 'none'` and `X-Frame-Options: DENY`. Runs on the wire harness's app (`registerServerApp`).
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { startWireApp, type WireApp } from './test/wire/wireApp.js';
import { credentialFor } from './test/wire/wireCredentials.js';
import type { WireCred } from './test/wire/wireTypes.js';

let wire: WireApp;

beforeAll(async () => {
  wire = await startWireApp();
});

afterAll(async () => {
  await wire.close();
});

const FRAMING = {
  'content-security-policy': "frame-ancestors 'none'",
  'x-frame-options': 'DENY',
};

/** The content type and the framing headers of the page at `url`. */
async function framingOf(url: string, cred?: WireCred) {
  const { query, headers } = credentialFor(cred, wire);
  const res = await wire.app.inject({
    url:
      url.replace('{root}', wire.rootUrl.slice(1)) + (query ? `?${query}` : ''),
    headers,
  });
  const picked: Record<string, unknown> = {};
  for (const name of Object.keys(FRAMING))
    if (res.headers[name] !== undefined) picked[name] = res.headers[name];
  return { type: res.headers['content-type'] ?? '', picked };
}

const SESSION: WireCred = { session: 'admin' };

describe('web UI pages refuse framing', () => {
  it.each<[string, string, WireCred?]>([
    ['SPA shell', '/', SESSION],
    ['SPA shell with a page title', '/browse/{root}/doc.md', SESSION],
    [
      'SPA shell under a share',
      '/browse/{root}/doc.md',
      { share: 'path', path: '{root}/doc.md' },
    ],
    ['sign-in page', '/'],
    ['shell as a static file', '/app/index.html'],
    ['magic-link verify page', '/auth/magic/verify'],
    ['magic-link callback error page', '/auth/magic/callback?token=bad'],
    ['OAuth callback page', '/oauth/callback?error=denied'],
  ])(
    '%s (%s)',
    {
      meta: {
        harm: 'access',
        catches:
          'Another website can show our pages in a frame and have people press buttons in them.',
      },
    },
    async (_kind, url, cred) => {
      const { type, picked } = await framingOf(url, cred);
      expect(type).toMatch(/^text\/html/);
      expect(picked).toEqual(FRAMING);
    },
  );
});
