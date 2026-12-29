import { type FastifyInstance, type FastifyRequest } from 'fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import {
  INSIDER_SEED,
  MACHINE_SEED,
  makeRuntimeConfig,
} from '../../testing/authFixture.js';
import { catalogRoutes } from '../../testing/catalogRoutes.js';
import { testApp } from '../../testing/testApp.js';
import { computeDeepShareKey, computePathKey } from '../../util/crypto.js';

const config = makeRuntimeConfig();

vi.mock('../../config/index.js', () => ({
  getConfig: () => config,
  resetConfig: vi.fn(),
}));
vi.mock('../../services/eventLog.js', () => ({ logEvent: vi.fn() }));
vi.mock('../../services/eventQueue.js', () => ({
  enqueue: vi.fn(),
  appendEvent: vi.fn(),
}));
vi.mock('../../util/configPersist.js', () => ({
  writeInsiderSeedToConfig: vi.fn(),
}));

const { addAccessHook } = await import('../../api/accessHook.js');
const { authStatusHandlers } = await import('./auth-status.js');
const { keysHandlers } = await import('../keys.js');
const { eventHandlers } = await import('../event.js');
const { encodeStack } = await import('../../services/deepShareStack.js');

const echo = (request: FastifyRequest) => ({
  accessMode: request.accessMode ?? null,
});

const CONTENT_PREFIXES = [
  '/api/path',
  '/api/file',
  '/api/raw',
  '/api/export',
  '/api/mermaid-export',
  '/api/plantuml-export',
  '/api/link-info',
];

let app: FastifyInstance;

beforeAll(async () => {
  app = testApp();
  // As production: the hook guards a scope of catalog routes only, so an
  // unknown URL reaches the root 404 handler.
  await app.register(async (scope) => {
    addAccessHook(scope);
    for (const prefix of CONTENT_PREFIXES) scope.get(`${prefix}/*`, echo);
    scope.post('/api/util/share-for', echo);
    scope.post('/api/rotate-key', echo);
    await scope.register(catalogRoutes(authStatusHandlers));
    await scope.register(catalogRoutes(keysHandlers));
    await scope.register(catalogRoutes(eventHandlers));
  });
  await app.ready();
});

afterAll(async () => {
  await app.close();
});

const DOC = '/r/docs/a.md';
const outsiderKey = computePathKey(INSIDER_SEED, DOC);
const BOGUS = '0'.repeat(32);

/** Query strings carrying `good` under each name, and both orders of mixing. */
const variants = (good: string) =>
  [
    ['k alone', `k=${good}`, 200],
    ['key alone', `key=${good}`, 200],
    ['both, k valid', `k=${good}&key=${BOGUS}`, 200],
    ['both, only key valid (k wins)', `k=${BOGUS}&key=${good}`, 401],
  ] as const;

describe('content routes accept k and key', () => {
  for (const prefix of CONTENT_PREFIXES) {
    it.each(variants(outsiderKey))(
      `${prefix}: %s`,
      {
        meta: {
          harm: 'broken-upgrade',
          catches:
            'Links sent out by older versions, with "key" in place of "k", stop opening.',
        },
      },
      async (_label, query, status) => {
        const res = await app.inject(`${prefix}${DOC}?${query}`);
        expect(res.statusCode).toBe(status);
        expect(res.statusCode === 200 ? res.json() : null).toEqual(
          status === 200 ? { accessMode: 'outsider' } : null,
        );
      },
    );
  }
});

describe('deep share keys accept k and key', () => {
  const stack = encodeStack([DOC]);
  const deepKey = computeDeepShareKey(INSIDER_SEED, DOC, {
    depth: 1,
    dirs: false,
    stack,
  });

  it.each(variants(deepKey))(
    '%s',
    {
      meta: {
        harm: 'broken-upgrade',
        catches:
          'Links to linked pages that older versions sent out stop opening.',
      },
    },
    async (_label, query, status) => {
      const res = await app.inject(
        `/api/file${DOC}?${query}&d=1&dirs=0&s=${stack}`,
      );
      expect(res.statusCode).toBe(status);
    },
  );
});

describe('/event accepts k and key', () => {
  const eventKey = computePathKey(MACHINE_SEED, '/event');

  it.each(variants(eventKey))(
    '%s',
    {
      meta: {
        harm: 'broken-upgrade',
        catches:
          'Services set up to send events with the older "key" are refused.',
      },
    },
    async (_label, query, status) => {
      const res = await app.inject({
        method: 'POST',
        url: `/event?${query}`,
        payload: { hello: 'world' },
      });
      expect(res.statusCode).toBe(status);
    },
  );
});
