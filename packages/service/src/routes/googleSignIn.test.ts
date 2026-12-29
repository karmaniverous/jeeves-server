import { Writable } from 'node:stream';

import cookie from '@fastify/cookie';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { RuntimeConfig } from '../config/types.js';
import { INSIDER_EMAIL, makeRuntimeConfig } from '../testing/authFixture.js';
import { testApp } from '../testing/testApp.js';

const state = vi.hoisted((): { config: unknown } => ({ config: null }));
const writeSeed = vi.hoisted(() => vi.fn(() => Promise.resolve()));

vi.mock('../config/index.js', () => ({
  getConfig: () => state.config,
  resetConfig: vi.fn(),
}));
vi.mock('../util/configPersist.js', () => ({
  writeInsiderSeedToConfig: writeSeed,
}));

const { googleSignInRoute } = await import('./googleSignIn.js');

/** `state` for a returnTo, as `/auth/login` encodes it. */
const encodeState = (returnTo: string): string =>
  Buffer.from(returnTo).toString('base64url');

let logLines: Record<string, unknown>[];
let app: FastifyInstance;

/** Answer Google's token and userinfo endpoints with this account. */
function googleReturns(email: string, verified = true): void {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) =>
      Promise.resolve(
        new Response(
          JSON.stringify(
            url.includes('token')
              ? { access_token: 'at', expires_in: 1, token_type: 'Bearer' }
              : { sub: '1', email, email_verified: verified },
          ),
          { status: 200 },
        ),
      ),
    ),
  );
}

async function buildApp(overrides: Partial<RuntimeConfig> = {}): Promise<void> {
  state.config = makeRuntimeConfig({
    overrides: {
      authModes: ['google', 'keys'],
      googleAuth: { clientId: 'client-id', clientSecret: 'client-secret' },
      sessionSecret: 's'.repeat(64),
      publicUrl: 'https://docs.example.com',
      branding: { name: 'Acme Docs', emoji: 'A' },
      ...overrides,
    },
  });
  logLines = [];
  const stream = new Writable({
    write(chunk: Buffer, _enc, cb) {
      logLines.push(JSON.parse(chunk.toString()) as Record<string, unknown>);
      cb();
    },
  });
  app = testApp({ logger: { level: 'warn', stream } });
  await app.register(cookie);
  await app.register(googleSignInRoute);
  await app.ready();
}

const callback = (accept?: string, returnTo = '/browse/j/a.md') =>
  app.inject({
    method: 'GET',
    url: `/auth/callback?code=c&state=${encodeState(returnTo)}`,
    headers: accept ? { accept } : {},
  });

const rejections = () =>
  logLines.filter((l) => l.msg === 'Google sign-in rejected');

beforeEach(() => {
  logLines = [];
});

afterEach(async () => {
  vi.unstubAllGlobals();
  await app.close();
});

describe('GET /auth/callback', () => {
  it(
    'shows a non-insider the rejection page',
    {
      meta: {
        harm: 'access',
        catches: 'Anyone with a Google account can sign in.',
      },
    },
    async () => {
      await buildApp({
        authModes: ['google', 'email'],
        accessContact: 'ops@example.com',
      });
      googleReturns('Stranger@Example.com');
      const res = await callback(
        'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      );
      expect(res.statusCode).toBe(403);
      expect(res.headers['content-type']).toBe('text/html; charset=utf-8');
      expect(res.headers['set-cookie']).toBeUndefined();
      expect(res.body).toContain('<strong>stranger@example.com</strong>');
      expect(res.body).toContain("isn't on the access list for Acme Docs");
      expect(res.body).toContain(
        'href="/auth/login?returnTo=%2Fbrowse%2Fj%2Fa.md&amp;prompt=select_account"',
      );
      expect(res.body).toContain('href="/browse/j/a.md#magicForm"');
      expect(res.body).toContain('href="mailto:ops@example.com"');
      expect(rejections()).toEqual([
        expect.objectContaining({
          level: 40,
          email: 'stranger@example.com',
          reason: 'not_insider',
        }),
      ]);
    },
  );

  it(
    'shows an unverified account the rejection page, even an insider',
    {
      meta: {
        harm: 'access',
        catches:
          'A Google account whose address was never confirmed can sign in as someone else.',
      },
    },
    async () => {
      await buildApp();
      googleReturns(INSIDER_EMAIL, false);
      const res = await callback();
      expect(res.statusCode).toBe(403);
      expect(res.body).toContain("email address isn't verified");
      expect(res.headers['set-cookie']).toBeUndefined();
      expect(rejections()).toEqual([
        expect.objectContaining({ email: INSIDER_EMAIL, reason: 'unverified' }),
      ]);
    },
  );

  it(
    'validates returnTo before echoing it',
    {
      meta: {
        harm: 'access',
        catches:
          'A sign-in link leads the person to another website afterwards.',
      },
    },
    async () => {
      await buildApp();
      googleReturns('stranger@example.com');
      const res = await callback(undefined, '//evil.example/x');
      expect(res.body).toContain(
        'returnTo=%2Fbrowse&amp;prompt=select_account',
      );
      expect(res.body).not.toContain('evil.example');
    },
  );
});
