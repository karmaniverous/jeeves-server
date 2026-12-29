import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { catalogRoutes } from '../../testing/catalogRoutes.js';
import { serverError, testApp } from '../../testing/testApp.js';

const writeSeed = vi.fn(() => Promise.resolve());
const appendEvent = vi.fn();

vi.mock('../../config/index.js', () => ({
  getConfig: () => ({
    roots: {},
    resolvedKeys: [],
    resolvedInsiders: [{ email: 'a@x.test', seed: 's', scopes: null }],
  }),
}));
vi.mock('../../util/configPersist.js', () => ({
  writeInsiderSeedToConfig: writeSeed,
}));
vi.mock('../../services/eventQueue.js', () => ({ appendEvent }));

const { sharingHandlers } = await import('./sharing.js');
const { shareForHandlers } = await import('./shareFor.js');

async function buildApp(email: string | undefined): Promise<FastifyInstance> {
  const app = testApp();
  app.addHook('preHandler', (request, _reply, done) => {
    if (email !== undefined) request.insiderEmail = email;
    done();
  });
  await app.register(
    catalogRoutes({ ...sharingHandlers, ...shareForHandlers }),
  );
  await app.ready();
  return app;
}

const rotate = (app: FastifyInstance) =>
  app.inject({ method: 'POST', url: '/api/rotate-key' });

describe('POST /api/rotate-key', () => {
  let app: FastifyInstance;

  beforeEach(() => {
    writeSeed.mockClear();
    appendEvent.mockClear();
  });

  afterEach(async () => {
    await app.close();
  });

  it(
    'answers 500 and logs nothing as rotated when the config write fails',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'A new share key could not be saved, and the page says that it was.',
      },
    },
    async () => {
      writeSeed.mockRejectedValueOnce(new Error('disk full'));
      app = await buildApp('a@x.test');
      const res = await rotate(app);

      expect(res.statusCode).toBe(500);
      expect(res.json()).not.toHaveProperty('code');
      expect(JSON.stringify(res.json())).not.toContain('disk full');
      expect(appendEvent).not.toHaveBeenCalled();
    },
  );

  it(
    'refuses a machine key (no insider email)',
    {
      meta: {
        harm: 'access',
        catches: "A machine key can replace a person's share key.",
      },
    },
    async () => {
      app = await buildApp(undefined);
      const res = await rotate(app);

      expect(res.json()).toEqual(
        serverError(
          'SERVER_MACHINE_KEY_NOT_ROTATABLE',
          'Machine keys are rotated in the server config, not through this route',
        ),
      );
      expect(writeSeed).not.toHaveBeenCalled();
      expect(appendEvent).not.toHaveBeenCalled();
    },
  );
});
