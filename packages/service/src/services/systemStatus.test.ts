// @vitest-environment node
/**
 * The system status (Decision 76, #325): each component's state, version
 * and problems from its own report; Qdrant from the watcher; the OpenClaw
 * gateway from `/readyz` at core's URL or the default.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

const urls = vi.hoisted(() => ({
  openclaw: undefined as string | undefined,
  broken: undefined as string | undefined,
}));
vi.mock('@karmaniverous/jeeves', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getServiceUrl: (name: string) => {
    if (name === urls.broken) throw new Error(`bad URL for ${name}`);
    if (name === 'openclaw') {
      if (!urls.openclaw) throw new Error('unknown service');
      return urls.openclaw;
    }
    return `http://${name}.test`;
  },
}));

const { checkSystem, DEFAULT_OPENCLAW_URL, PROBE_TIMEOUT_MS } =
  await import('./systemStatus.js');
const { packageVersion } = await import('../util/packageVersion.js');

type Answer = { status: number; body: unknown } | 'unreachable';

/** A fetch answering by URL. */
function fetchFor(answers: Record<string, Answer>) {
  return vi.fn((url: string, init?: { signal?: AbortSignal }) => {
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    const answer = answers[url] as Answer | undefined;
    if (!answer || answer === 'unreachable')
      return Promise.reject(new TypeError('fetch failed'));
    return Promise.resolve({
      status: answer.status,
      json: () =>
        typeof answer.body === 'string'
          ? Promise.reject(new SyntaxError('not JSON'))
          : Promise.resolve(answer.body),
    } as Response);
  }) as unknown as typeof fetch;
}

const healthy = (version: string, health: object = {}) => ({
  status: 200,
  body: { name: 'x', version, uptime: 1, status: 'healthy', health },
});
const COLLECTION = { collection: { name: 'c', pointCount: 1, dimensions: 3 } };
const ALL_UP: Record<string, Answer> = {
  'http://watcher.test/status': healthy('0.20.0', COLLECTION),
  'http://runner.test/status': healthy('0.9.0'),
  'http://meta.test/status': healthy('0.7.0'),
  [`${DEFAULT_OPENCLAW_URL}/readyz`]: {
    status: 200,
    body: { ready: true, failing: [] },
  },
};

const byName = async (answers: Record<string, Answer>) =>
  Object.fromEntries(
    (await checkSystem(fetchFor(answers))).components.map((c) => [c.name, c]),
  );

beforeEach(() => {
  urls.openclaw = undefined;
  urls.broken = undefined;
});

describe('checkSystem', () => {
  it('reports every component up, in display order, with versions', async () => {
    const status = await checkSystem(fetchFor(ALL_UP));
    expect(Date.parse(status.checkedAt)).not.toBeNaN();
    expect(status.components).toEqual([
      { name: 'server', state: 'up', version: packageVersion, problems: [] },
      { name: 'watcher', state: 'up', version: '0.20.0', problems: [] },
      { name: 'qdrant', state: 'up', problems: [] },
      { name: 'runner', state: 'up', version: '0.9.0', problems: [] },
      { name: 'meta', state: 'up', version: '0.7.0', problems: [] },
      { name: 'openclaw', state: 'up', problems: [] },
    ]);
  });

  it('gives each probe its own abort signal for the budget', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    try {
      await checkSystem(fetchFor(ALL_UP));
      expect(timeout.mock.calls).toEqual(
        Array.from({ length: 4 }, () => [PROBE_TIMEOUT_MS]),
      );
    } finally {
      timeout.mockRestore();
    }
  });

  it('a service core cannot resolve is down alone, not the whole check', async () => {
    urls.broken = 'runner';
    const status = await byName(ALL_UP);
    expect(status.runner).toEqual({
      name: 'runner',
      state: 'down',
      problems: ['No URL configured: bad URL for runner'],
    });
    expect(status.watcher.state).toBe('up');
    expect(status.meta.state).toBe('up');
  });

  it('names an unparsable URL as it is when unreachable', async () => {
    urls.openclaw = 'not a url';
    const status = await byName(ALL_UP);
    expect(status.openclaw.problems).toEqual(['Not reachable at not a url']);
  });

  it('shows failing indexing as a degraded watcher, with since when', async () => {
    const watcher = await byName({
      ...ALL_UP,
      'http://watcher.test/status': {
        status: 200,
        body: {
          version: '0.20.0',
          status: 'degraded',
          health: {
            ...COLLECTION,
            embedding: {
              state: 'failing',
              failingSince: '2026-10-01T00:00:00Z',
            },
            vcs: { trippedRoots: 2 },
          },
        },
      },
    });
    expect(watcher.watcher).toEqual({
      name: 'watcher',
      state: 'degraded',
      version: '0.20.0',
      problems: [
        'Indexing is failing',
        'Version tracking stopped on 2 root(s)',
      ],
      failingSince: '2026-10-01T00:00:00Z',
    });
    expect(watcher.qdrant.state).toBe('up');
  });

  it('a problem makes a service degraded even when it reports healthy', async () => {
    const c = await byName({
      ...ALL_UP,
      'http://watcher.test/status': healthy('0.20.0', {
        ...COLLECTION,
        embedding: { state: 'failing' },
        vcs: { trippedRoots: 0 },
      }),
    });
    expect(c.watcher).toEqual({
      name: 'watcher',
      state: 'degraded',
      version: '0.20.0',
      problems: ['Indexing is failing'],
    });
  });

  it('degraded without a known cause names the reported status', async () => {
    const c = await byName({
      ...ALL_UP,
      'http://runner.test/status': {
        status: 200,
        body: { version: '1', status: 'degraded', health: {} },
      },
    });
    expect(c.runner).toMatchObject({
      state: 'degraded',
      problems: ['Reports degraded'],
    });
  });

  it('reports the health error, and Qdrant down, when the watcher cannot read its collection', async () => {
    const c = await byName({
      ...ALL_UP,
      'http://watcher.test/status': {
        status: 200,
        body: {
          version: '0.20.0',
          status: 'degraded',
          health: { error: 'The health check failed.' },
        },
      },
    });
    expect(c.watcher).toMatchObject({
      state: 'degraded',
      problems: ['The health check failed.'],
    });
    expect(c.qdrant).toEqual({
      name: 'qdrant',
      state: 'down',
      problems: ['jeeves-watcher cannot read its Qdrant collection'],
    });
  });

  it('a watcher that is down leaves Qdrant unknown', async () => {
    const c = await byName({
      ...ALL_UP,
      'http://watcher.test/status': 'unreachable',
    });
    expect(c.watcher).toEqual({
      name: 'watcher',
      state: 'down',
      problems: ['Not reachable at http://watcher.test'],
    });
    expect(c.qdrant).toMatchObject({ state: 'unknown' });
  });

  it.each([
    [
      'unhealthy',
      { status: 200, body: { version: '1', status: 'unhealthy' } },
      ['Reports unhealthy'],
    ],
    [
      'an HTTP error',
      { status: 500, body: { message: 'x' } },
      ['Answered HTTP 500'],
    ],
    [
      'a body that is not JSON',
      { status: 502, body: 'Bad Gateway' },
      ['Answered HTTP 502'],
    ],
    ['a JSON array', { status: 200, body: [1] }, ['Answered HTTP 200']],
    ['a JSON number', { status: 200, body: 5 }, ['Answered HTTP 200']],
  ])('a service answering %s is down', async (_why, answer, problems) => {
    const c = await byName({
      ...ALL_UP,
      'http://meta.test/status': answer,
    });
    expect(c.meta).toMatchObject({ state: 'down', problems });
  });

  it('an HTTP error from the watcher leaves Qdrant unknown', async () => {
    const c = await byName({
      ...ALL_UP,
      'http://watcher.test/status': {
        status: 500,
        body: { health: COLLECTION },
      },
    });
    expect(c.qdrant.state).toBe('unknown');
  });

  it('an unready gateway is degraded, naming what fails', async () => {
    const c = await byName({
      ...ALL_UP,
      [`${DEFAULT_OPENCLAW_URL}/readyz`]: {
        status: 503,
        body: { ready: false, failing: ['slack', { id: 'hooks' }] },
      },
    });
    expect(c.openclaw).toEqual({
      name: 'openclaw',
      state: 'degraded',
      problems: ['Not ready: slack', 'Not ready: {"id":"hooks"}'],
    });
    const bare = await byName({
      ...ALL_UP,
      [`${DEFAULT_OPENCLAW_URL}/readyz`]: {
        status: 503,
        body: { ready: false },
      },
    });
    expect(bare.openclaw.problems).toEqual(['Not ready']);
  });

  it('a gateway answering something else is down', async () => {
    const c = await byName({
      ...ALL_UP,
      [`${DEFAULT_OPENCLAW_URL}/readyz`]: { status: 404, body: { error: 'x' } },
    });
    expect(c.openclaw).toMatchObject({
      state: 'down',
      problems: ['Answered HTTP 404'],
    });
    const gone = await byName({
      ...ALL_UP,
      [`${DEFAULT_OPENCLAW_URL}/readyz`]: 'unreachable',
    });
    expect(gone.openclaw.problems).toEqual([
      `Not reachable at ${DEFAULT_OPENCLAW_URL}`,
    ]);
  });

  it("uses core's openclaw URL when it names one", async () => {
    urls.openclaw = 'http://gw.test:9999';
    const fetchFn = fetchFor({
      ...ALL_UP,
      'http://gw.test:9999/readyz': { status: 200, body: { ready: true } },
    });
    const status = await checkSystem(fetchFn);
    expect(status.components.at(-1)).toMatchObject({ state: 'up' });
  });
});
