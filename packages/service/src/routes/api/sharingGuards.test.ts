/**
 * The sharing handlers' own guards, behind the access hook: the server's
 * content links need the `_internal` key and the page they link to, and
 * `shareFor` needs the sharer's seed (a request without a scope list shares
 * as an unscoped sharer).
 *
 * @packageDocumentation
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { type FastifyInstance } from 'fastify';
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import type { ResolvedKey } from '../../config/types.js';
import { catalogRoutes } from '../../testing/catalogRoutes.js';
import { serverError, testApp } from '../../testing/testApp.js';
import { fsPathToUrl, getRoots } from '../../util/platform.js';

/** The package root the handlers see: content pages but no README. */
const serverRoot = vi.hoisted(() => ({ dir: '' }));
vi.mock('package-directory', () => ({
  packageDirectorySync: () => serverRoot.dir,
}));

const config = vi.hoisted(
  (): {
    roots: Record<string, string>;
    resolvedKeys: ResolvedKey[];
    resolvedInsiders: never[];
  } => ({ roots: {}, resolvedKeys: [], resolvedInsiders: [] }),
);
vi.mock('../../config/index.js', () => ({
  getConfig: () => config,
  resetConfig: vi.fn(),
}));

/** The seed and scope list the next request carries. */
const caller = vi.hoisted((): { seed?: string; scoped: boolean } => ({
  scoped: false,
}));

const INTERNAL: ResolvedKey = {
  name: '_internal',
  seed: 'internal-seed-0123456789',
  scopes: null,
};

let app: FastifyInstance;

beforeAll(async () => {
  serverRoot.dir = fs.mkdtempSync(
    path.join(os.tmpdir(), 'jeeves-server-root-'),
  );
  fs.mkdirSync(path.join(serverRoot.dir, 'content'));
  fs.writeFileSync(path.join(serverRoot.dir, 'content', 'privacy.md'), '# P');
  config.roots = { s: serverRoot.dir };

  const { sharingHandlers } = await import('./sharing.js');
  const { shareForHandlers } = await import('./shareFor.js');
  app = testApp();
  app.addHook('preHandler', (request, _reply, done) => {
    request.accessMode = 'insider';
    request.authSeed = caller.seed;
    if (caller.scoped) request.scopes = [];
    done();
  });
  await app.register(
    catalogRoutes({ ...sharingHandlers, ...shareForHandlers }),
  );
  await app.ready();
});

afterAll(async () => {
  await app.close();
  fs.rmSync(serverRoot.dir, { recursive: true, force: true });
});

afterEach(() => {
  config.resolvedKeys = [];
  caller.seed = undefined;
  caller.scoped = false;
});

describe('readmeLink and contentLink', () => {
  it('need the _internal key', async () => {
    const missing = serverError(
      'SERVER_INTERNAL_KEY_MISSING',
      'Unavailable: no _internal key is configured',
    );
    const readme = await app.inject('/api/readme-link');
    expect(readme.statusCode).toBe(500);
    expect(readme.json()).toEqual(missing);
    const privacy = await app.inject('/api/content-link/privacy');
    expect(privacy.json()).toEqual(missing);
  });

  it('answers 404 when the package has no README', async () => {
    config.resolvedKeys = [INTERNAL];
    const res = await app.inject('/api/readme-link');
    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual(
      serverError('SERVER_NOT_FOUND', 'README.md not found'),
    );
    // The content pages beside it still link.
    const privacy = await app.inject('/api/content-link/privacy');
    expect(privacy.statusCode).toBe(200);
    // Under root `s` on POSIX; on Windows, under the drive that holds it.
    const page = fsPathToUrl(
      path.join(serverRoot.dir, 'content', 'privacy.md'),
      getRoots(config.roots),
    );
    const prefix = `/browse${page}?k=`;
    expect(privacy.json<{ url: string }>().url.slice(0, prefix.length)).toBe(
      prefix,
    );
  });
});

describe('shareFor', () => {
  const shareFor = (payload: Record<string, unknown>) =>
    app.inject({ method: 'POST', url: '/api/util/share-for', payload });

  it('needs the sharer’s seed', async () => {
    const res = await shareFor({ path: '/s/content/privacy.md', insiders: [] });
    expect(res.statusCode).toBe(401);
    expect(res.json()).toEqual(
      serverError('SERVER_UNAUTHORIZED', 'Authentication required'),
    );
  });

  it('shares as an unscoped sharer when the request has no scope list', async () => {
    caller.seed = 'sharer-seed-0123456789';
    const res = await shareFor({ path: '/s/content/privacy.md', insiders: [] });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      url: '/browse/s/content/privacy.md',
      type: 'insider',
    });
  });

  it('shares the same way with an empty scope list', async () => {
    caller.seed = 'sharer-seed-0123456789';
    caller.scoped = true;
    const res = await shareFor({ path: '/s/content/privacy.md', insiders: [] });
    expect(res.json()).toMatchObject({ type: 'insider' });
  });
});
