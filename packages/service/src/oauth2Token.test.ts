import fs from 'node:fs';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { getConfig } from './config/index.js';
import { CODE_TTL_MS } from './services/authorizationServer/codes.js';
import { WIRE_EMAILS } from './test/wire/wireFixture.js';
import { patchConfig, TEST_CLIENT_ID } from './testing/grantWire.js';
import {
  enableOAuth,
  eventsOf,
  pkcePair,
  REDIRECT_URI,
  useOAuthWire,
} from './testing/oauth2Client.js';
import {
  oauthErrorOf as errorOf,
  oauthFailure as failed,
} from './testing/oauth2Replies.js';
import { codeExchange } from './testing/oauth2Requests.js';

const fx = useOAuthWire();

afterEach(() => {
  vi.useRealTimers();
});

describe('the authorization code', () => {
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
  ])(
    'is refused with %s, and used up',
    {
      meta: {
        harm: 'access',
        catches:
          'A stolen authorization code can be exchanged for tokens by someone who did not start the sign-in.',
      },
    },
    async (_name, change, error) => {
      const { code, verifier } = await fx.client.codeFor();
      expect(
        errorOf(await fx.client.token(codeExchange(code, verifier, change))),
      ).toEqual(failed(error));
      expect(fx.as.store.list()).toEqual([]);
    },
  );

  it(
    'presented by another allowed client is invalid_grant, and used up',
    {
      meta: {
        harm: 'access',
        catches:
          'Another allowed app can exchange a code that was issued to this one.',
      },
    },
    async () => {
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
          await fx.client.token(
            codeExchange(code, verifier, { client_id: 'other' }),
          ),
        ),
      ).toEqual(failed('invalid_grant'));
      expect(
        errorOf(await fx.client.token(codeExchange(code, verifier))),
      ).toEqual(failed('invalid_grant'));
    },
  );

  it(
    'is refused after 60 seconds',
    {
      meta: {
        harm: 'access',
        catches:
          'An authorization code found later, such as in a log, still gives tokens.',
      },
    },
    async () => {
      const { code, verifier } = await fx.client.codeFor();
      vi.useFakeTimers({ now: Date.now() + CODE_TTL_MS, toFake: ['Date'] });
      expect(
        errorOf(await fx.client.token(codeExchange(code, verifier))),
      ).toEqual(failed('invalid_grant'));
    },
  );

  it(
    'presented again revokes the grant its first use created',
    {
      meta: {
        harm: 'access',
        catches:
          'A code that was used twice, a sign of theft, leaves the connection it made alive.',
      },
    },
    async () => {
      const { code, verifier } = await fx.client.codeFor();
      const first = await fx.client.token(codeExchange(code, verifier));
      expect(first.statusCode).toBe(200);
      const [grant] = fx.as.store.list();
      expect(
        errorOf(await fx.client.token(codeExchange(code, verifier))),
      ).toEqual(failed('invalid_grant'));
      expect(fx.as.store.list()).toEqual([]);
      expect(
        fx.as.tokens.lookup(
          first.json<{ access_token: string }>().access_token,
        ),
      ).toBeUndefined();
      expect(await eventsOf(fx.mcp, 'grant_reused')).toEqual([
        expect.objectContaining({
          grantId: grant.id,
          actor: WIRE_EMAILS.admin,
        }),
      ]);
      expect((await eventsOf(fx.mcp, 'grant_revoked'))[0]).toMatchObject({
        grantId: grant.id,
        reason: 'reused',
      });
    },
  );

  it(
    'presented twice at once ends with no grant and no tokens',
    {
      meta: {
        harm: 'access',
        catches:
          'A stolen code sent at the same moment as the real one gives the thief tokens.',
      },
    },
    async () => {
      const { code, verifier } = await fx.client.codeFor();
      const answers = await Promise.all([
        fx.client.token(codeExchange(code, verifier)),
        fx.client.token(codeExchange(code, verifier)),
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
    },
  );

  it(
    'is invalid_grant once its insider is gone from config',
    {
      meta: {
        harm: 'access',
        catches:
          'A person removed from the config can still finish connecting an app.',
      },
    },
    async () => {
      const { code, verifier } = await fx.client.codeFor({ role: 'scoped' });
      const { insiders } = JSON.parse(
        fs.readFileSync(getConfig().configPath, 'utf8'),
      ) as { insiders: Record<string, unknown> };
      patchConfig({
        insiders: Object.fromEntries(
          Object.entries(insiders).filter(([e]) => e !== WIRE_EMAILS.scoped),
        ),
      });
      expect(
        errorOf(await fx.client.token(codeExchange(code, verifier))),
      ).toEqual(failed('invalid_grant'));
    },
  );
});
