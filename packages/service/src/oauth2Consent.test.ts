import { describe, expect, it } from 'vitest';

import type { WIRE_EMAILS } from './test/wire/wireFixture.js';
import {
  authorizeQuery,
  ISSUER,
  pkcePair,
  requestIdOf,
  sessionOf,
  useOAuthWire,
} from './testing/oauth2Client.js';

const fx = useOAuthWire();
const { challenge } = pkcePair();

/**
 * A request shown to an insider on the consent page.
 *
 * @param scope - The `scope` asked for.
 * @returns Its id.
 */
async function shown(
  scope = 'read write destructive',
  role: keyof typeof WIRE_EMAILS = 'admin',
): Promise<string> {
  const res = await fx.client.authorize(authorizeQuery(challenge, { scope }));
  const location = String(res.headers.location);
  await fx.client.continueTo(location, sessionOf(role));
  return requestIdOf(location);
}

const admin = { ...sessionOf('admin'), origin: ISSUER };

describe('the consent POST is refused (403, the request kept)', () => {
  it.each([
    [
      'from another origin',
      { ...sessionOf('admin'), origin: 'https://evil.example' },
    ],
    ['without an Origin', sessionOf('admin')],
    [
      'from the public origin with a path',
      { ...sessionOf('admin'), origin: `${ISSUER}/` },
    ],
    ['without a session', { origin: ISSUER }],
    ['from another insider', { ...sessionOf('scoped'), origin: ISSUER }],
  ])(
    '%s',
    {
      meta: {
        harm: 'access',
        catches:
          "Another website, or another person, can press Allow in someone's name.",
      },
    },
    async (_name, headers) => {
      const id = await shown();
      const res = await fx.client.consent(
        { request: id, decision: 'allow', permission: 'read' },
        headers,
      );
      expect(res.statusCode).toBe(403);
      expect(res.headers['content-type']).toMatch(/^text\/html/);
      expect(res.headers.location).toBeUndefined();
      expect(fx.as.pending.get(id)).toBeDefined();
    },
  );

  it(
    'for a request never shown on the consent page',
    {
      meta: {
        harm: 'access',
        catches: 'A request can be allowed that the person was never shown.',
      },
    },
    async () => {
      const res = await fx.client.authorize(authorizeQuery(challenge));
      const id = requestIdOf(res.headers.location);
      expect(
        (await fx.client.consent({ request: id, decision: 'deny' }, admin))
          .statusCode,
      ).toBe(403);
    },
  );

  it.each([
    ['an unknown request id', () => ({ request: 'nope', decision: 'deny' })],
    ['no request id', () => ({ decision: 'deny' })],
    ['no decision', (id: string) => ({ request: id, permission: 'read' })],
    [
      'another decision',
      (id: string) => ({ request: id, decision: 'maybe', permission: 'read' }),
    ],
    [
      'Allow without a level',
      (id: string) => ({ request: id, decision: 'allow' }),
    ],
    [
      'Allow with an unknown level',
      (id: string) => ({ request: id, decision: 'allow', permission: 'admin' }),
    ],
  ])(
    'for %s',
    {
      meta: {
        harm: 'access',
        catches: 'An Allow without a valid level is accepted.',
      },
    },
    async (_name, fields) => {
      const id = await shown();
      const res = await fx.client.consent(fields(id), admin);
      expect(res.statusCode).toBe(403);
      expect(fx.as.pending.get(id)).toBeDefined();
    },
  );

  it(
    'for a level above the one asked for',
    {
      meta: {
        harm: 'access',
        catches: 'An app is given a higher level than the consent page showed.',
      },
    },
    async () => {
      const id = await shown('read');
      const res = await fx.client.consent(
        { request: id, decision: 'allow', permission: 'write' },
        admin,
      );
      expect(res.statusCode).toBe(403);
      expect(fx.as.pending.get(id)).toBeDefined();
    },
  );
});
