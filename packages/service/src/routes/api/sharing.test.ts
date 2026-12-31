import { type FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { scopesAt } from '../../auth/scopeLevels.js';
import type { NormalizedScopes } from '../../config/types.js';
import { catalogRoutes } from '../../testing/catalogRoutes.js';
import { serverError, testApp } from '../../testing/testApp.js';

vi.mock('../../config/index.js', () => ({
  getConfig: () => ({ roots: {}, resolvedKeys: [], resolvedInsiders: [] }),
  resetConfig: vi.fn(),
}));

const { sharingHandlers } = await import('./sharing.js');
const { shareForHandlers } = await import('./shareFor.js');

const contentScope: NormalizedScopes = {
  allow: ['/j/content/**'],
  deny: [],
  explicitAllow: [],
  explicitDeny: [],
};

async function buildApp(
  seed: string | undefined,
  scopes: NormalizedScopes | null,
): Promise<FastifyInstance> {
  const app = testApp();
  app.addHook('preHandler', (request, _reply, done) => {
    request.authSeed = seed;
    request.scopes = scopesAt(scopes, 'read');
    done();
  });
  await app.register(
    catalogRoutes({ ...sharingHandlers, ...shareForHandlers }),
  );
  await app.ready();
  return app;
}

const share = (app: FastifyInstance, payload: Record<string, unknown>) =>
  app.inject({ method: 'POST', url: '/api/share', payload });

describe('POST /api/share', () => {
  let app: FastifyInstance;

  afterEach(async () => {
    await app.close();
  });

  describe('scoped sharer', () => {
    beforeEach(async () => {
      app = await buildApp('seed', contentScope);
    });

    it(
      'refuses an out-of-scope target with 403',
      {
        meta: {
          harm: 'access',
          catches: 'Someone can share a file that they may not see themselves.',
        },
      },
      async () => {
        const res = await share(app, { path: '/j/config/secret.json' });
        expect(res.statusCode).toBe(403);
        expect(res.json()).toEqual(
          serverError(
            'SERVER_OUT_OF_SCOPE',
            'Path is outside your access scope',
          ),
        );
      },
    );
  });

  it.each([
    ['a plain link', {}],
    ['a deep link', { depth: 1 }],
  ])(
    '%s ends when the person asked',
    {
      meta: {
        harm: 'access',
        catches: 'A link that was meant to end works for ever.',
      },
    },
    async (_name, options) => {
      app = await buildApp('seed', null);
      const expiry = String(Date.now() + 60_000);
      const res = await share(app, { path: '/j/a.md', expiry, ...options });
      const { url } = res.json<{ url: string }>();
      expect(new URL(url, 'http://x').searchParams.get('exp')).toBe(expiry);
    },
  );
});
