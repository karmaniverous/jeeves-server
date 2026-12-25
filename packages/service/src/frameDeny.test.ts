/**
 * Framing refusal end to end (Decision 79, row T10f): every HTML page of the web UI (the SPA shell, the sign-in page, the magic-link pages, the OAuth callback page, the shell served from `/app/`) carries `frame-ancestors 'none'` and `X-Frame-Options: DENY`; one reply of each other kind (JSON, files, redirects, raw HTML with its sandbox) is unchanged. Runs on the wire harness's app (`registerServerApp`).
 */

import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { WIRE_SCENARIOS } from './test/wire/scenarios.js';
import { startWireApp, type WireApp } from './test/wire/wireApp.js';
import { credentialFor } from './test/wire/wireCredentials.js';
import { sendScenario } from './test/wire/wireRun.js';
import type { WireScenario } from './test/wire/wireTypes.js';

let wire: WireApp;

beforeAll(async () => {
  wire = await startWireApp();
});

afterAll(async () => {
  await wire.close();
});

// Each scenario resets the app before it is sent (sendScenario), and the
// other tests here only read, so no reset after each test.
afterEach(() => {
  vi.restoreAllMocks();
});

const FRAMING = {
  'content-security-policy': "frame-ancestors 'none'",
  'x-frame-options': 'DENY',
};

/** The scenario named `name`. */
function scenario(name: string): WireScenario {
  const found = WIRE_SCENARIOS.find((s) => s.name === name);
  if (!found) throw new Error(`no scenario ${name}`);
  return found;
}

/** The framing headers a reply carries (absent ones left out). */
async function framingOf(s: WireScenario) {
  const res = await sendScenario(wire, s);
  const picked: Record<string, unknown> = {};
  for (const name of Object.keys(FRAMING))
    if (res.headers[name] !== undefined) picked[name] = res.headers[name];
  return { type: res.headers['content-type'] ?? '', picked };
}

describe('web UI pages refuse framing', () => {
  it.each([
    ['SPA shell', 'spa home session'],
    ['SPA shell with a page title', 'spa browse session'],
    ['SPA shell under a share', 'spa browse path share'],
    ['sign-in page', 'spa home none'],
    ['shell as a static file', 'spa asset'],
    ['magic-link verify page', 'auth magic verify'],
    ['magic-link callback error page', 'auth magic callback bad token'],
    ['OAuth callback page', 'oauth callback error'],
  ])('%s (%s)', async (_kind, name) => {
    const { type, picked } = await framingOf(scenario(name));
    expect(type).toMatch(/^text\/html/);
    expect(picked).toEqual(FRAMING);
  });
});

describe('the Connect page (Decision 35) and its user guide page (#356)', () => {
  it.each(['/connect', '/connect/guide'])(
    'serves the shell at %s, refusing framing',
    async (url) => {
      const cred = credentialFor({ session: 'admin' }, wire);
      const res = await wire.app.inject({ url, headers: cred.headers });
      expect(res.statusCode).toBe(200);
      expect(res.body).toContain('wire spa');
      expect(res.headers['x-frame-options']).toBe('DENY');
      expect(res.headers['content-security-policy']).toBe(
        "frame-ancestors 'none'",
      );
    },
  );
});

describe('the addresses the Connect page had before 3.22 (Decision 212)', () => {
  it.each([
    ['/mcp-key', '/connect'],
    ['/mcp-key/guide', '/connect/guide'],
    ['/mcp-key?k=abc&x=1', '/connect?k=abc&x=1'],
    ['/mcp-key/guide?x=1', '/connect/guide?x=1'],
    ['/mcp%2Dkey?x=1', '/connect?x=1'],
  ])('%s redirects to %s, signed in or not', async (url, location) => {
    const cred = credentialFor({ session: 'admin' }, wire);
    for (const headers of [cred.headers, {}]) {
      const res = await wire.app.inject({ url, headers });
      expect(res.statusCode).toBe(302);
      expect(res.headers.location).toBe(location);
    }
  });
});

describe('JSON and file routes are unchanged', () => {
  it('raw HTML keeps only its sandbox', async () => {
    const res = await sendScenario(wire, scenario('raw html'));
    expect(res.headers['content-security-policy']).toBe('sandbox');
    expect(res.headers).not.toHaveProperty('x-frame-options');
  });

  it.each([
    ['a JSON reply', 'status'],
    ['a JSON error', 'browse file out of scope'],
    ['a JSON error of a page route', 'auth callback error'],
    ['a Markdown file', 'raw markdown'],
    ['an image', 'raw png'],
    ['a diagram', 'diagram registered and cached'],
    ['an export', 'export docx cached'],
    ['a static file', 'favicon'],
    ['a redirect of a page route', 'auth login'],
    ['a shortlink', 'go relative'],
  ])('%s (%s) carries no framing header', async (_kind, name) => {
    const { picked } = await framingOf(scenario(name));
    expect(picked).not.toHaveProperty('x-frame-options');
    // An SVG's own `sandbox` is no framing rule.
    expect(picked['content-security-policy'] ?? '').not.toContain('frame-');
  });
});
