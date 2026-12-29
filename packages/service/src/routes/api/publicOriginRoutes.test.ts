import cookie from '@fastify/cookie';
import { type FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { RuntimeConfig } from '../../config/types.js';
import {
  INSIDER_EMAIL,
  INSIDER_SEED,
  makeRuntimeConfig,
} from '../../testing/authFixture.js';
import { catalogRoutes } from '../../testing/catalogRoutes.js';
import { testApp } from '../../testing/testApp.js';

const state = vi.hoisted((): { config: unknown } => ({ config: null }));
const sendMock = vi.hoisted(() => vi.fn(() => Promise.resolve()));

vi.mock('../../config/index.js', () => ({
  getConfig: () => state.config,
  resetConfig: vi.fn(),
}));
vi.mock('../../services/email.js', () => ({ sendMagicLinkEmail: sendMock }));
vi.mock('../../services/eventQueue.js', () => ({ appendEvent: vi.fn() }));
vi.mock('../../util/configPersist.js', () => ({
  writeInsiderSeedToConfig: vi.fn(),
}));

const { magicLinkHandlers } = await import('./magicLink.js');
const { sharingHandlers } = await import('./sharing.js');
const { shareForHandlers } = await import('./shareFor.js');
const { googleSignInRoute } = await import('../googleSignIn.js');
const { setSessionCookie } = await import('../../auth/session.js');

const FORGED = {
  host: 'evil.example',
  'x-forwarded-host': 'evil.example',
  'x-forwarded-proto': 'https',
};

/** Configure email + Google login, optionally with publicUrl. */
function useConfig(overrides: Partial<RuntimeConfig> = {}): void {
  state.config = makeRuntimeConfig({
    overrides: {
      authModes: ['keys', 'email', 'google'],
      emailAuth: { smtpUrl: 'smtp://localhost', fromAddress: 'a@b.example' },
      googleAuth: { clientId: 'client-id', clientSecret: 'client-secret' },
      sessionSecret: 's'.repeat(64),
      ...overrides,
    },
  });
}

async function buildApp(): Promise<FastifyInstance> {
  const app = testApp();
  await app.register(cookie);
  app.addHook('preHandler', (request, _reply, done) => {
    request.authSeed = INSIDER_SEED;
    request.scopes = [];
    done();
  });
  await app.register(catalogRoutes(magicLinkHandlers));
  await app.register(
    catalogRoutes({ ...sharingHandlers, ...shareForHandlers }),
  );
  await app.register(googleSignInRoute);
  app.get('/set-cookie', (request, reply) => {
    setSessionCookie(reply, request, INSIDER_EMAIL, 's'.repeat(64));
    return reply.send({ ok: true });
  });
  await app.ready();
  return app;
}

afterEach(() => {
  sendMock.mockClear();
});

describe('magic link origin', () => {
  it(
    'builds the emailed link on publicUrl despite forged headers',
    {
      meta: {
        harm: 'access',
        catches:
          'The link in a sign-in mail leads to an address that the request made up, so its token is stolen.',
      },
    },
    async () => {
      useConfig({ publicUrl: 'https://docs.example.com' });
      const app = await buildApp();

      const res = await app.inject({
        method: 'POST',
        url: '/api/auth/magic',
        headers: FORGED,
        payload: { email: INSIDER_EMAIL },
      });
      await app.close();

      expect(res.statusCode).toBe(200);
      const link = (sendMock.mock.calls[0] as unknown[])[1] as string;
      expect(new URL(link).origin).toBe('https://docs.example.com');
      expect(new URL(link).pathname).toBe('/auth/magic/callback');
    },
  );

  it(
    'uses trusted forwarding headers only with trustProxyHeaders',
    {
      meta: {
        harm: 'access',
        catches:
          'A server without a proxy believes the address a request claims, so a sign-in link can be led away.',
      },
    },
    async () => {
      useConfig({ trustProxyHeaders: true });
      const app = await buildApp();

      await app.inject({
        method: 'POST',
        url: '/api/auth/magic',
        headers: { host: 'internal:1934', 'x-forwarded-host': 'proxy.example' },
        payload: { email: INSIDER_EMAIL },
      });
      await app.close();

      const link = (sendMock.mock.calls[0] as unknown[])[1] as string;
      expect(new URL(link).host).toBe('proxy.example');
    },
  );
});

describe('session cookie secure flag', () => {
  const setCookie = async () => {
    const app = await buildApp();
    const res = await app.inject({ url: '/set-cookie', headers: FORGED });
    await app.close();
    return String(res.headers['set-cookie']);
  };

  it(
    'is secure for an https publicUrl',
    {
      meta: {
        harm: 'secrets',
        catches:
          'The session cookie is also sent over connections that are not encrypted.',
      },
    },
    async () => {
      useConfig({ publicUrl: 'https://docs.example.com' });
      expect(await setCookie()).toMatch(/;\s*Secure/i);
    },
  );
});
