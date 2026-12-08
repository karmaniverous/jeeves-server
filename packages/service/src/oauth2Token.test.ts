// @vitest-environment node
/**
 * `POST /oauth2/token` through the real app (spec 3.19 §5.1 points 5-6, §5.2, §6.4, §6.5; Decisions 141, 155): a code exchanged once, by its client, with its redirect URI and PKCE verifier, for its resource; a second use revoking the grant the first created. The request's own errors are in `oauth2TokenRequest.test.ts`, refresh in `oauth2Refresh.test.ts`.
 */

import fs from 'node:fs';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { getConfig } from './config/index.js';
import { CODE_TTL_MS } from './services/authorizationServer/codes.js';
import { WIRE_EMAILS } from './test/wire/wireFixture.js';
import { patchConfig, TEST_CLIENT_ID } from './testing/grantWire.js';
import {
  enableOAuth,
  eventsOf,
  MCP_RESOURCE,
  pkcePair,
  REDIRECT_URI,
  useOAuthWire,
} from './testing/oauth2Client.js';
import {
  oauthErrorOf as errorOf,
  oauthFailure as failed,
} from './testing/oauth2Replies.js';

const fx = useOAuthWire();

afterEach(() => {
  vi.useRealTimers();
});

/** A code exchange's fields, with changes. */
const exchange = (
  code: string,
  verifier: string,
  change: Record<string, string | undefined> = {},
): Record<string, string> => {
  const fields: Record<string, string | undefined> = {
    grant_type: 'authorization_code',
    code,
    redirect_uri: REDIRECT_URI,
    client_id: TEST_CLIENT_ID,
    code_verifier: verifier,
    resource: MCP_RESOURCE,
    ...change,
  };
  return Object.fromEntries(
    Object.entries(fields).filter(
      (e): e is [string, string] => e[1] !== undefined,
    ),
  );
};

describe('the authorization code', () => {
  it('is exchanged for a grant and its tokens (spec §6.4)', async () => {
    const { code, verifier } = await fx.client.codeFor({ permission: 'read' });
    const res = await fx.client.token(exchange(code, verifier));
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.json()).toEqual({
      access_token: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/) as unknown,
      token_type: 'Bearer',
      expires_in: 3600,
      refresh_token: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/) as unknown,
      scope: 'read offline_access',
    });
    expect(fx.as.store.listFor(WIRE_EMAILS.admin)).toEqual([
      expect.objectContaining({
        clientId: TEST_CLIENT_ID,
        clientName: 'Test client',
        resource: 'mcp',
        permission: 'read',
      }),
    ]);
    expect(await eventsOf(fx.mcp, 'grant_issued')).toHaveLength(1);
  });

  it('names offline_access even when it was not asked for (a refresh token is always issued), and may omit resource', async () => {
    const { code, verifier } = await fx.client.codeFor({
      query: { scope: 'write' },
    });
    const res = await fx.client.token(
      exchange(code, verifier, { resource: undefined }),
    );
    const first = res.json<{ scope: string; refresh_token: string }>();
    expect(first.scope).toBe('write offline_access');
    // The refresh reply says the same: the scope never widens or narrows.
    const next = await fx.client.token({
      grant_type: 'refresh_token',
      refresh_token: first.refresh_token,
      client_id: TEST_CLIENT_ID,
    });
    expect(next.json()).toMatchObject({ scope: 'write offline_access' });
  });

  it.each([
    [
      'another client',
      { client_id: 'https://other.example/c.json' },
      'invalid_client',
    ],
    [
      'another redirect URI',
      { redirect_uri: 'https://client.example/other' },
      'invalid_grant',
    ],
    [
      'a wrong PKCE verifier',
      { code_verifier: pkcePair().verifier },
      'invalid_grant',
    ],
    ['an unknown code', { code: 'nope' }, 'invalid_grant'],
  ])('is refused with %s, and used up', async (_name, change, error) => {
    const { code, verifier } = await fx.client.codeFor();
    expect(
      errorOf(await fx.client.token(exchange(code, verifier, change))),
    ).toEqual(failed(error));
    expect(fx.as.store.list()).toEqual([]);
  });

  it('presented by another allowed client is invalid_grant, and used up', async () => {
    await enableOAuth(fx.mcp, {
      clients: {
        static: [
          {
            clientId: TEST_CLIENT_ID,
            name: 'Test client',
            redirectUris: [REDIRECT_URI],
          },
          { clientId: 'other', name: 'Other', redirectUris: [REDIRECT_URI] },
        ],
      },
    });
    const { code, verifier } = await fx.client.codeFor();
    expect(
      errorOf(
        await fx.client.token(exchange(code, verifier, { client_id: 'other' })),
      ),
    ).toEqual(failed('invalid_grant'));
    expect(errorOf(await fx.client.token(exchange(code, verifier)))).toEqual(
      failed('invalid_grant'),
    );
  });

  it('is refused after 60 seconds', async () => {
    const { code, verifier } = await fx.client.codeFor();
    vi.useFakeTimers({ now: Date.now() + CODE_TTL_MS, toFake: ['Date'] });
    expect(errorOf(await fx.client.token(exchange(code, verifier)))).toEqual(
      failed('invalid_grant'),
    );
  });

  it('presented again revokes the grant its first use created', async () => {
    const { code, verifier } = await fx.client.codeFor();
    const first = await fx.client.token(exchange(code, verifier));
    expect(first.statusCode).toBe(200);
    const [grant] = fx.as.store.list();
    expect(errorOf(await fx.client.token(exchange(code, verifier)))).toEqual(
      failed('invalid_grant'),
    );
    expect(fx.as.store.list()).toEqual([]);
    expect(
      fx.as.tokens.lookup(first.json<{ access_token: string }>().access_token),
    ).toBeUndefined();
    expect(await eventsOf(fx.mcp, 'grant_reused')).toEqual([
      expect.objectContaining({ grantId: grant.id, actor: WIRE_EMAILS.admin }),
    ]);
    expect((await eventsOf(fx.mcp, 'grant_revoked'))[0]).toMatchObject({
      grantId: grant.id,
      reason: 'reused',
    });
  });

  it('presented again after its grant ended is invalid_grant, logging no reuse', async () => {
    const { code, verifier } = await fx.client.codeFor();
    const first = await fx.client.token(exchange(code, verifier));
    await fx.client.revoke({
      token: first.json<{ refresh_token: string }>().refresh_token,
    });
    expect(errorOf(await fx.client.token(exchange(code, verifier)))).toEqual(
      failed('invalid_grant'),
    );
    expect(await eventsOf(fx.mcp, 'grant_reused')).toEqual([]);
  });

  it('presented twice at once ends with no grant and no tokens', async () => {
    const { code, verifier } = await fx.client.codeFor();
    const answers = await Promise.all([
      fx.client.token(exchange(code, verifier)),
      fx.client.token(exchange(code, verifier)),
    ]);
    // The second arrives while the first creates its grant: the grant ends
    // at once and the first gets no tokens either.
    for (const res of answers)
      expect(errorOf(res)).toEqual(failed('invalid_grant'));
    expect(fx.as.store.list()).toEqual([]);
    expect(fx.as.tokens.size).toBe(0);
    expect((await eventsOf(fx.mcp, 'grant_revoked'))[0]).toMatchObject({
      reason: 'reused',
    });
  });

  it('is invalid_grant once its insider is gone from config', async () => {
    const { code, verifier } = await fx.client.codeFor({ role: 'scoped' });
    const { insiders } = JSON.parse(
      fs.readFileSync(getConfig().configPath, 'utf8'),
    ) as { insiders: Record<string, unknown> };
    patchConfig({
      insiders: Object.fromEntries(
        Object.entries(insiders).filter(([e]) => e !== WIRE_EMAILS.scoped),
      ),
    });
    expect(errorOf(await fx.client.token(exchange(code, verifier)))).toEqual(
      failed('invalid_grant'),
    );
  });

  it('is invalid_client once the client is no longer allowed', async () => {
    const { code, verifier } = await fx.client.codeFor();
    await enableOAuth(fx.mcp, { clients: { static: [] } });
    expect(errorOf(await fx.client.token(exchange(code, verifier)))).toEqual(
      failed('invalid_client'),
    );
  });
});
