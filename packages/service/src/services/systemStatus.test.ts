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

const { checkSystem, DEFAULT_OPENCLAW_URL } = await import('./systemStatus.js');

type Answer = { status: number; body: unknown } | 'unreachable';

/** A fetch answering by URL. */
function fetchFor(answers: Record<string, Answer>) {
  return vi.fn<typeof fetch>((url, init) => {
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    const answer = answers[new Request(url).url.replace(/\/$/, '')] as
      Answer | undefined;
    if (!answer || answer === 'unreachable')
      return Promise.reject(new TypeError('fetch failed'));
    return Promise.resolve(
      new Response(
        // A text is an answer that isn't JSON.
        typeof answer.body === 'string'
          ? answer.body
          : JSON.stringify(answer.body),
        { status: answer.status },
      ),
    );
  });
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
  it(
    'shows failing indexing as a degraded watcher, with since when',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'The search index is out of date and the status page says that all is well.',
      },
    },
    async () => {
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
    },
  );
});
