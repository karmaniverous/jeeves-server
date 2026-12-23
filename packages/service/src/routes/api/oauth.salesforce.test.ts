/**
 * #275: a provider's `defaultExpiresIn` gives a lifetime to tokens sent
 * without `expires_in`; `refresh=true` forces a refresh; the provider's
 * other token fields are kept (`extra`), merged on refresh and returned
 * (never `id_token`); a refresh re-reads the file under its lock, so
 * concurrent calls refresh once.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { serverError } from '../../testing/testApp.js';
import { buildReply, buildRoutes } from './oauth.testHelpers.js';

let tmpDir: string;
let mockConfig: Record<string, unknown> | null = null;

vi.mock('../../config/index.js', () => ({
  getConfig: () => mockConfig,
}));

const HOUR = 3600;
const credFile = () => path.join(tmpDir, 'salesforce-org-oauth2.json');

/** Write the credential, obtained `ageSeconds` ago. */
function writeCred(ageSeconds: number, fields: Record<string, unknown> = {}) {
  fs.writeFileSync(
    credFile(),
    JSON.stringify({
      provider: 'salesforce',
      account: 'org',
      access_token: 'old',
      refresh_token: 'r1',
      token_type: 'Bearer',
      obtained_at: new Date(Date.now() - ageSeconds * 1000).toISOString(),
      tokenUrl: 'https://login.example.com/token',
      clientId: 'cid',
      clientSecret: 'csecret',
      extra: {
        instance_url: 'https://old.my.example.com',
        id_token: 'jwt',
        signature: 's1',
      },
      ...fields,
    }),
  );
}

/** A token endpoint answering `body`. */
function tokenEndpoint(body: Record<string, unknown>, ok = true) {
  const fetch = vi.fn().mockResolvedValue({
    ok,
    json: () => Promise.resolve(body),
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

/** Call a credential route. */
async function call(
  route: '/api/oauth/token' | '/api/oauth/status',
  extra: Record<string, string> = {},
) {
  const routes = await buildRoutes();
  const { reply, capture } = buildReply();
  await routes[route].handler(
    {
      query: { provider: 'salesforce', account: 'org', ...extra },
      accessMode: 'insider',
    },
    reply,
  );
  return capture;
}

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jeeves-oauth-sf-'));
  mockConfig = {
    oauth: {
      credentialDir: tmpDir,
      providers: {
        salesforce: {
          authUrl: 'https://login.example.com/authorize',
          tokenUrl: 'https://login.example.com/token',
          pkce: true,
          defaultScopes: [],
          defaultExpiresIn: HOUR,
        },
      },
    },
  };
});

afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('defaultExpiresIn (#275)', () => {
  it('reports a token without expires_in valid within the default', async () => {
    const fetch = tokenEndpoint({});
    writeCred(HOUR - 60);
    const res = await call('/api/oauth/token');
    expect(res.body).toMatchObject({ access_token: 'old' });
    const left = (res.body as { expires_in_seconds: number })
      .expires_in_seconds;
    expect(left).toBeGreaterThan(50);
    expect(left).toBeLessThanOrEqual(60);
    expect(fetch).not.toHaveBeenCalled();
    expect((await call('/api/oauth/status')).body).toMatchObject({
      expired: false,
    });
  });

  it('refreshes it once the default has passed', async () => {
    tokenEndpoint({ access_token: 'new', token_type: 'Bearer' });
    writeCred(HOUR + 60);
    expect((await call('/api/oauth/status')).body).toMatchObject({
      expired: true,
    });
    const res = await call('/api/oauth/token');
    expect(res.statusCode).toBe(200);
    expect(res.body).toMatchObject({ access_token: 'new' });
    // A fresh default lifetime (floored to whole seconds).
    expect(
      (res.body as { expires_in_seconds: number }).expires_in_seconds,
    ).toBeGreaterThanOrEqual(HOUR - 2);
  });

  it("prefers the token's own expires_in", async () => {
    const fetch = tokenEndpoint({});
    writeCred(HOUR + 60, { expires_in: 2 * HOUR });
    expect((await call('/api/oauth/token')).body).toMatchObject({
      access_token: 'old',
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('without a default, a token without expires_in never expires', async () => {
    const providers = (
      mockConfig!.oauth as { providers: Record<string, object> }
    ).providers;
    delete (providers.salesforce as { defaultExpiresIn?: number })
      .defaultExpiresIn;
    tokenEndpoint({});
    writeCred(100 * HOUR);
    expect((await call('/api/oauth/token')).body).toMatchObject({
      access_token: 'old',
      expires_in_seconds: null,
    });
  });
});

describe('refresh=true (#275)', () => {
  it('refreshes a valid token now', async () => {
    const fetch = tokenEndpoint({ access_token: 'forced' });
    writeCred(60);
    const res = await call('/api/oauth/token', { refresh: 'true' });
    expect(res.body).toMatchObject({ access_token: 'forced' });
    expect(fetch).toHaveBeenCalledTimes(1);
    const params = new URLSearchParams(
      (fetch.mock.calls[0] as [string, { body: string }])[1].body,
    );
    expect(params.get('refresh_token')).toBe('r1');
  });

  it.each(['false', '0'])(
    'refresh=%s refreshes only an expired token, like leaving it out',
    async (refresh) => {
      const fetch = tokenEndpoint({ access_token: 'forced' });
      writeCred(60);
      expect((await call('/api/oauth/token', { refresh })).body).toMatchObject({
        access_token: 'old',
      });
      expect(fetch).not.toHaveBeenCalled();
    },
  );

  it('accepts refresh=1 too', async () => {
    tokenEndpoint({ access_token: 'forced' });
    writeCred(60);
    expect(
      (await call('/api/oauth/token', { refresh: '1' })).body,
    ).toMatchObject({ access_token: 'forced' });
  });

  it.each([
    ['no refresh token is stored', { refresh_token: undefined }, true],
    ['the provider refuses', {}, false],
  ])('is 401 when %s', async (_why, fields, ok) => {
    tokenEndpoint({ error: 'invalid_grant' }, ok);
    writeCred(60, fields);
    const res = await call('/api/oauth/token', { refresh: 'true' });
    expect(res.statusCode).toBe(401);
    expect(res.body).toMatchObject({
      code: serverError('SERVER_OAUTH_REFRESH_FAILED', 'x').code,
    });
  });
});

describe('extra fields (#275)', () => {
  it('returns them, never id_token', async () => {
    tokenEndpoint({});
    writeCred(60);
    expect((await call('/api/oauth/token')).body).toEqual({
      access_token: 'old',
      token_type: 'Bearer',
      expires_in_seconds: expect.any(Number) as number,
      extra: { instance_url: 'https://old.my.example.com', signature: 's1' },
    });
  });

  it('merges a refresh response into them, keeping what it omits', async () => {
    tokenEndpoint({
      access_token: 'new',
      instance_url: 'https://new.my.example.com',
      issued_at: '42',
    });
    writeCred(60);
    await call('/api/oauth/token', { refresh: 'true' });
    const stored = JSON.parse(fs.readFileSync(credFile(), 'utf8')) as {
      extra: Record<string, unknown>;
      refresh_token: string;
    };
    expect(stored.extra).toEqual({
      instance_url: 'https://new.my.example.com',
      id_token: 'jwt',
      signature: 's1',
      issued_at: '42',
    });
    expect(stored.refresh_token).toBe('r1');
  });

  it('adds nothing for a file without extra', async () => {
    tokenEndpoint({});
    writeCred(60, { extra: undefined });
    expect((await call('/api/oauth/token')).body).not.toHaveProperty('extra');
  });

  it('adds nothing when only id_token is stored', async () => {
    tokenEndpoint({});
    writeCred(60, { extra: { id_token: 'jwt' } });
    expect((await call('/api/oauth/token')).body).not.toHaveProperty('extra');
  });
});

describe('concurrent refreshes', () => {
  it('refresh once: the second call uses the first call\u2019s token', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const fetch = vi.fn().mockImplementation(async () => {
      await gate;
      return { ok: true, json: () => Promise.resolve({ access_token: 'new' }) };
    });
    vi.stubGlobal('fetch', fetch);
    writeCred(HOUR + 60);

    const both = Promise.all([
      call('/api/oauth/token'),
      call('/api/oauth/token'),
    ]);
    // Let both calls read the expired file before the refresh answers.
    await new Promise((resolve) => setTimeout(resolve, 50));
    release();
    const [a, b] = await both;
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(a.body).toMatchObject({ access_token: 'new' });
    expect(b.body).toMatchObject({ access_token: 'new' });
  });
});
