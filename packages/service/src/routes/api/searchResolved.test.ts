/**
 * Search filters each hit by the path it resolves to (review of PR #330): a hit the watcher indexed through a link inside a root is dropped when the link leads to a denied folder. Real file system, mocked watcher.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { type FastifyInstance } from 'fastify';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';

import { makeRuntimeConfig, scopes } from '../../testing/authFixture.js';
import { catalogRoutes } from '../../testing/catalogRoutes.js';
import { testApp } from '../../testing/testApp.js';
import { getRoots, rootUrlOf } from '../../util/platform.js';

const dir = fs.realpathSync.native(
  fs.mkdtempSync(path.join(os.tmpdir(), 'jeeves-search-resolved-')),
);
fs.mkdirSync(path.join(dir, 'secret'));
fs.mkdirSync(path.join(dir, 'docs'));
fs.writeFileSync(path.join(dir, 'secret', 'key.md'), '# key');
fs.writeFileSync(path.join(dir, 'docs', 'a.md'), '# a');
fs.symlinkSync(path.join(dir, 'secret'), path.join(dir, 'open'), 'junction');
const config = makeRuntimeConfig({ overrides: { roots: { base: dir } } });

vi.mock('@karmaniverous/jeeves', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getServiceUrl: () => 'http://watcher.test',
}));
vi.mock('../../config/index.js', () => ({ getConfig: () => config }));

const { createSearchHandlers } = await import('./search.js');

const HITS = [path.join(dir, 'docs', 'a.md'), path.join(dir, 'open', 'key.md')];
const urlOf = (p: string) => rootUrlOf(p, getRoots({ base: dir }))!;

let app: FastifyInstance;

beforeAll(async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() =>
      Promise.resolve(
        new Response(
          JSON.stringify(
            HITS.map((file_path, i) => ({
              id: String(i),
              score: 1 - i / 10,
              payload: { file_path, chunk_text: 'text' },
            })),
          ),
        ),
      ),
    ),
  );
  app = testApp();
  app.addHook('preHandler', (request, _reply, done) => {
    request.accessMode = 'insider';
    request.scopes = [
      scopes(['/**'], [`${urlOf(path.join(dir, 'secret'))}/**`]),
    ];
    done();
  });
  await app.register(catalogRoutes(createSearchHandlers()));
  await app.ready();
});

afterAll(async () => {
  await app.close();
  vi.unstubAllGlobals();
  fs.rmSync(path.join(dir, 'open'), { force: true });
  fs.rmSync(dir, { recursive: true, force: true });
});

it(
  'drops a hit reached through a link to a denied folder',
  {
    meta: {
      harm: 'access',
      catches:
        'The search shows the text of a denied file that a link leads to.',
    },
  },
  async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/search',
      payload: { query: 'key', limit: 10 },
    });
    expect(res.statusCode).toBe(200);
    const paths = res
      .json<{ results: { browsePath: string }[] }>()
      .results.map((r) => `/${r.browsePath}`);
    expect(paths).toEqual([urlOf(HITS[0])]);
  },
);
