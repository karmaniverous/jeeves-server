import { type FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { makeRuntimeConfig } from '../../testing/authFixture.js';
import { catalogRoutes } from '../../testing/catalogRoutes.js';
import { testApp } from '../../testing/testApp.js';

const search = vi.hoisted(() => vi.fn());
const listFacets = vi.hoisted(() => vi.fn());
const createWatcherClient = vi.hoisted(() =>
  vi.fn(() => ({ search, listFacets })),
);

vi.mock('@karmaniverous/jeeves', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getServiceUrl: () => 'http://watcher.test',
}));
vi.mock('@karmaniverous/jeeves-watcher-sdk', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  createWatcherClient,
}));
vi.mock('../../config/index.js', () => ({
  getConfig: () => makeRuntimeConfig(),
}));
vi.mock('../../util/platform.js', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getRoots: () => [],
  rootUrlOf: (fsPath: string) =>
    fsPath.startsWith('/outside/') ? null : fsPath,
}));

const { createSearchHandlers } = await import('./search.js');

let app: FastifyInstance;

beforeEach(async () => {
  search.mockReset();
  listFacets.mockReset();
  createWatcherClient.mockClear();
  app = testApp();
  app.addHook('preHandler', (request, _reply, done) => {
    request.accessMode = 'insider';
    request.scopes = [];
    done();
  });
  await app.register(catalogRoutes(createSearchHandlers()));
  await app.ready();
});

afterEach(async () => {
  await app.close();
});

const postSearch = (payload: object) =>
  app.inject({ method: 'POST', url: '/api/search', payload });

describe('POST /api/search', () => {
  it(
    'never shows a hit under no root, whose raw path could read as a root id',
    {
      meta: {
        harm: 'access',
        catches:
          'The search shows files from outside the folders that the server offers.',
      },
    },
    async () => {
      search.mockResolvedValue(
        ['/outside/r/x.md', '/r/a.md'].map((file_path, i) => ({
          id: String(i),
          score: 0.9,
          payload: { file_path, chunk_text: 't' },
        })),
      );
      const res = await postSearch({ query: 'q', limit: 3 });
      expect(
        res
          .json<{ results: { browsePath: string }[] }>()
          .results.map((r) => r.browsePath),
      ).toEqual(['r/a.md']);
    },
  );
});
