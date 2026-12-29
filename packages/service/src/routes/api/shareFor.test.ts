import { type FastifyInstance, type FastifyRequest } from 'fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import {
  INSIDER_EMAIL,
  makeRuntimeConfig,
  scopes,
} from '../../testing/authFixture.js';
import { catalogRoutes } from '../../testing/catalogRoutes.js';
import { testApp } from '../../testing/testApp.js';
import { computeInsiderKey } from '../../util/crypto.js';

const SCOPED_MACHINE_SEED = 'scoped-machine-seed-0123456789';
const config = makeRuntimeConfig({
  extraKeys: [
    {
      name: 'scoped',
      seed: SCOPED_MACHINE_SEED,
      scopes: scopes(['/r/other/**']),
    },
  ],
  extraInsiders: [
    {
      email: 'bob@example.com',
      seed: 'bob-seed-0123456789',
      scopes: scopes(['/r/other/**']),
      keyCreatedAt: null,
    },
  ],
});

vi.mock('../../config/index.js', () => ({
  getConfig: () => config,
  resetConfig: vi.fn(),
}));
vi.mock('../../util/configPersist.js', () => ({
  writeInsiderSeedToConfig: vi.fn(),
}));

const { addAccessHook } = await import('../../api/accessHook.js');
const { sharingHandlers } = await import('./sharing.js');
const { shareForHandlers } = await import('./shareFor.js');

let app: FastifyInstance;

beforeAll(async () => {
  app = testApp();
  await app.register(async (api) => {
    addAccessHook(api);
    api.get('/api/file/*', (request: FastifyRequest) => ({
      accessMode: request.accessMode ?? null,
      path: '/' + (request.params as { '*': string })['*'],
    }));
    await api.register(
      catalogRoutes({ ...sharingHandlers, ...shareForHandlers }),
    );
  });
  await app.ready();
});

afterAll(async () => {
  await app.close();
});

const DOC = '/r/docs/a.md';

describe('share-for blocked paths', () => {
  it(
    "blocks a path outside the sharer's scopes",
    {
      meta: {
        harm: 'access',
        catches: 'Someone can share a file that they may not see themselves.',
      },
    },
    async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/api/util/share-for?k=${computeInsiderKey(SCOPED_MACHINE_SEED)}`,
        payload: { path: DOC, insiders: [INSIDER_EMAIL] },
      });
      expect(res.json()).toEqual({
        url: null,
        type: 'blocked',
        reason: 'Sharer does not have access to this path',
        blocked: [],
      });
    },
  );
});
