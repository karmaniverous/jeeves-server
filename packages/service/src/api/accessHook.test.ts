import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { COOKIE_NAME, createSessionCookie } from '../auth/session.js';
import { accessHookApp } from '../testing/accessHookApp.js';
import {
  INSIDER_EMAIL,
  INSIDER_SEED,
  MACHINE_SEED,
  makeRuntimeConfig,
  scopes,
} from '../testing/authFixture.js';
import { MASKED_500, serverError } from '../testing/testApp.js';
import { computeInsiderKey } from '../util/crypto.js';

const SECRET = 's'.repeat(64);
const SCOPED_MACHINE_SEED = 'scoped-machine-seed-0123456789';

const config = makeRuntimeConfig({
  extraKeys: [
    { name: 'scoped', seed: SCOPED_MACHINE_SEED, scopes: scopes(['/r/**']) },
  ],
  overrides: { sessionSecret: SECRET },
});

vi.mock('../config/index.js', () => ({ getConfig: () => config }));

let app: FastifyInstance;

beforeAll(async () => {
  app = await accessHookApp(await import('./accessHook.js'));
});

afterAll(async () => {
  await app.close();
});

const sessionCookie = {
  [COOKIE_NAME]: createSessionCookie(INSIDER_EMAIL, SECRET),
};

describe('machineSeed entries', () => {
  it.each([
    ['no header', {}, 'X-API-Key header required'],
    ['a wrong seed', { 'x-api-key': 'wrong' }, 'Invalid API key'],
    ['an insider seed', { 'x-api-key': INSIDER_SEED }, 'Invalid API key'],
  ])(
    'refuse %s',
    {
      meta: {
        harm: 'access',
        catches:
          "The key route for machines accepts something other than the machine's seed.",
      },
    },
    async (_label, headers, error) => {
      const res = await app.inject({
        url: `/insider-key?k=${computeInsiderKey(MACHINE_SEED)}`,
        headers,
      });
      expect(res.statusCode).toBe(401);
      expect(res.json()).toEqual(serverError('SERVER_UNAUTHORIZED', error));
    },
  );
});

describe('routes outside the catalog', () => {
  it(
    'fail closed inside the catalog scope',
    {
      meta: {
        harm: 'access',
        catches:
          'A new route that nobody gave an access class is open to everyone.',
      },
    },
    async () => {
      const res = await app.inject({
        url: '/not-an-entry',
        cookies: sessionCookie,
      });
      expect(res.statusCode).toBe(500);
      expect(res.json()).toEqual(MASKED_500);
    },
  );
});
