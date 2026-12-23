/**
 * The background service probe behind `/status` (`serviceProbe`): it
 * probes at registration, again every 60 seconds until the app closes, and
 * keeps the last results when a refresh fails.
 *
 * @packageDocumentation
 */

import Fastify from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { waitFor } from '../testing/waitFor.js';

const urls = vi.hoisted(() => ({ broken: false }));
vi.mock('@karmaniverous/jeeves', async (importOriginal) => {
  const mod = await importOriginal<Record<string, unknown>>();
  return {
    ...mod,
    getServiceUrl: (name: string) => {
      if (urls.broken) throw new Error(`no URL for ${name}`);
      return `http://svc.test/${name}`;
    },
  };
});

vi.mock('../config/index.js', () => ({
  getConfig: () => ({
    port: 1934,
    chromePath: '',
    authModes: ['keys'],
    resolvedInsiders: [],
    resolvedKeys: [],
    events: {},
    plantuml: { jarPath: '', servers: [] },
    eventQueuePath: '/nonexistent/event-queue.jsonl',
  }),
}));

/** The version each service reports; `null` while unreachable. */
let version: string | null = '1.0.0';
const fetchMock = vi.fn(() =>
  version === null
    ? Promise.reject(new Error('unreachable'))
    : Promise.resolve(Response.json({ version })),
);
vi.stubGlobal('fetch', fetchMock);

const { serviceProbe } = await import('./status.js');
const { standardServerHandlers } = await import('./standard.js');

interface Services {
  watcher: { reachable: boolean; version?: string };
  lastChecked: string | null;
}

/** `health.services` of the status reply. */
async function services(): Promise<Services> {
  const { body } = await standardServerHandlers().status(
    { params: {}, query: {}, body: {} },
    { query: {} } as never,
  );
  return (body as { health: { services: Services } }).health.services;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  version = '1.0.0';
  urls.broken = false;
  fetchMock.mockClear();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('serviceProbe', () => {
  it('probes now, then every 60 seconds, until the app closes', async () => {
    const app = Fastify();
    await app.register(serviceProbe);
    await app.ready();
    await waitFor(async () => {
      expect((await services()).watcher).toMatchObject({
        reachable: true,
        version: '1.0.0',
      });
    });

    version = null;
    const probes = fetchMock.mock.calls.length;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fetchMock.mock.calls.length).toBeGreaterThan(probes);
    await waitFor(async () => {
      expect((await services()).watcher.reachable).toBe(false);
    });

    await app.close();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('keeps the last results when a refresh fails, logging why', async () => {
    const app = Fastify();
    await app.register(serviceProbe);
    await app.ready();
    await waitFor(async () => {
      expect((await services()).watcher.reachable).toBe(true);
    });
    const before = await services();
    const logged = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);

    urls.broken = true;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(logged).toHaveBeenCalledWith(
      'Failed to refresh service status cache:',
      expect.objectContaining({ message: 'no URL for watcher' }),
    );
    // The cache is answered as it was; no new URL is needed to read it.
    expect(await services()).toEqual(before);

    await app.close();
  });
});
