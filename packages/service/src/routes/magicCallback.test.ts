/**
 * Magic-link sign-in (`GET /auth/magic/callback`): a valid link signs an
 * insider in; a first sign-in saves the insider's new key first, and when it
 * can't be saved the sign-in fails with no session (T7: config writes fail
 * loudly). Bad and missing tokens and non-insiders are refused.
 *
 * @packageDocumentation
 */

import cookie from '@fastify/cookie';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { RuntimeConfig } from '../config/types.js';
import { INSIDER_EMAIL, makeRuntimeConfig } from '../testing/authFixture.js';
import { testApp } from '../testing/testApp.js';
import { signToken } from '../util/magicToken.js';

const state = vi.hoisted((): { config: unknown } => ({ config: null }));
const writeSeed = vi.hoisted(() => vi.fn(() => Promise.resolve()));

vi.mock('../config/index.js', () => ({ getConfig: () => state.config }));
vi.mock('../util/configPersist.js', () => ({
  writeInsiderSeedToConfig: writeSeed,
}));

const { magicCallbackRoute } = await import('./magicCallback.js');

const SECRET = 's'.repeat(64);

let app: FastifyInstance;

async function buildApp(overrides: Partial<RuntimeConfig> = {}): Promise<void> {
  state.config = makeRuntimeConfig({
    overrides: {
      authModes: ['email', 'keys'],
      sessionSecret: SECRET,
      ...overrides,
    },
  });
  app = testApp();
  await app.register(cookie);
  await app.register(magicCallbackRoute);
  await app.ready();
}

const callback = (token?: string) =>
  app.inject({
    method: 'GET',
    url: `/auth/magic/callback${token === undefined ? '' : `?token=${encodeURIComponent(token)}`}`,
  });

/** An insider entry with no seed yet (first sign-in). */
const unseeded = () => ({
  email: INSIDER_EMAIL,
  seed: '',
  scopes: null,
  keyCreatedAt: null,
});

beforeEach(() => {
  writeSeed.mockClear();
});

afterEach(async () => {
  await app.close();
});

describe('GET /auth/magic/callback', () => {
  it('signs a seeded insider in without writing config', async () => {
    await buildApp();
    const res = await callback(
      signToken({ email: INSIDER_EMAIL, returnTo: '/browse/j' }, SECRET),
    );
    expect(res.statusCode).toBe(302);
    expect(res.headers.location).toBe('/browse/j');
    expect(res.headers['set-cookie']).toBeDefined();
    expect(writeSeed).not.toHaveBeenCalled();
  });

  it('saves a first-sign-in key before the session is issued', async () => {
    await buildApp({ resolvedInsiders: [unseeded()] });
    const res = await callback(signToken({ email: INSIDER_EMAIL }, SECRET));
    expect(res.statusCode).toBe(302);
    expect(res.headers.location).toBe('/browse');
    expect(res.headers['set-cookie']).toBeDefined();
    expect(writeSeed).toHaveBeenCalledExactlyOnceWith(
      INSIDER_EMAIL,
      expect.stringMatching(/^[0-9a-f]{64}$/u),
      expect.any(String),
    );
  });

  it('fails with no session when the first-sign-in key cannot be saved, and the retry writes again', async () => {
    const insider = unseeded();
    await buildApp({ resolvedInsiders: [insider] });
    writeSeed.mockRejectedValueOnce(new Error('disk full'));
    const res = await callback(signToken({ email: INSIDER_EMAIL }, SECRET));
    expect(res.statusCode).toBe(500);
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(res.body).not.toContain('disk full');
    // No seed is left in the running config by the failed write.
    expect(insider.seed).toBe('');

    const retry = await callback(signToken({ email: INSIDER_EMAIL }, SECRET));
    expect(retry.statusCode).toBe(302);
    expect(writeSeed).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['no token', undefined, 400],
    [
      'a tampered token',
      `${signToken({ email: INSIDER_EMAIL }, SECRET)}x`,
      400,
    ],
    [
      'a token for someone else',
      signToken({ email: 'eve@example.com' }, SECRET),
    ],
  ] as const)(
    'refuses %s with no session',
    async (_name, token, status = 403) => {
      await buildApp();
      const res = await callback(token);
      expect(res.statusCode).toBe(status);
      expect(res.headers['set-cookie']).toBeUndefined();
    },
  );

  it('answers 500 without a session secret', async () => {
    await buildApp({ sessionSecret: null });
    const res = await callback(signToken({ email: INSIDER_EMAIL }, SECRET));
    expect(res.statusCode).toBe(500);
    expect(res.headers['set-cookie']).toBeUndefined();
  });
});
