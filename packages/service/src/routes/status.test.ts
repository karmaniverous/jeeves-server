import type { FastifyRequest } from 'fastify';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@karmaniverous/jeeves', async (importOriginal) => {
  const mod = await importOriginal<Record<string, unknown>>();
  return {
    ...mod,
    getServiceUrl: (name: string) =>
      `http://127.0.0.1:${name === 'watcher' ? '1936' : name === 'runner' ? '1937' : '1938'}`,
  };
});

// Mock fetch so service health checks don't make real HTTP calls
const mockFetch = vi.fn().mockRejectedValue(new Error('not reachable'));
vi.stubGlobal('fetch', mockFetch);

// Mock config
const mockConfig = {
  port: 1934,
  chromePath: '/usr/bin/chromium',
  authModes: ['keys'],
  resolvedInsiders: [{ email: 'a@b.com' }, { email: 'c@d.com' }],
  resolvedKeys: [{ name: 'primary' }],
  events: {
    deploy: { cmd: 'deploy.sh', schema: {} },
    notify: { cmd: 'notify.sh', schema: {} },
  },
  plantuml: {
    jarPath: '/tools/plantuml.jar',
    servers: ['https://plantuml.com/plantuml'],
  },
  exportFormats: ['pdf', 'docx', 'zip'],
  eventQueuePath: '/nonexistent/event-queue.jsonl',
};

vi.mock('../config/index.js', () => ({
  getConfig: () => mockConfig,
}));

// Must import AFTER mock
const { standardServerHandlers } = await import('./standard.js');

/** The status handler's body for `request`. */
async function callStatus(request: unknown): Promise<unknown> {
  const { body } = await standardServerHandlers().status(
    { params: {}, query: {}, body: {} },
    request as FastifyRequest,
  );
  return body;
}

/** Call the /status handler as `request`, then close its hooks. */
async function statusAs(request: unknown) {
  const result = await callStatus(request);
  return (result as { health: Record<string, unknown> }).health;
}

describe('status exposure (Decision 22)', () => {
  const identity = (scopes: unknown) => ({
    query: {},
    access: { entry: 'status', class: 'public', identity: { scopes } },
  });

  it.each([
    ['no identity', { query: {} }],
    ['a scoped identity', identity([{ allow: ['/**'], deny: [] }])],
  ])(
    'omits them for %s',
    {
      meta: {
        harm: 'access',
        catches:
          'The commands that events start are shown to people who are not administrators.',
      },
    },
    async (_label, request) => {
      const health = await statusAs(request);
      expect(health.events).toEqual([{ name: 'deploy' }, { name: 'notify' }]);
      expect(health.chrome).toEqual({ configured: true });
      expect(health.port).toBe(1934);
    },
  );
});
