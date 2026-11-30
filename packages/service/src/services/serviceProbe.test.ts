// @vitest-environment node
/**
 * The `/status` service check on the shared probe (Dev Plan T6d): `/status`
 * first, then `/health`; only a 2xx JSON object counts; the probe's budget
 * applies to each attempt.
 */

import { describe, expect, it, vi } from 'vitest';

import { checkService, type Fetch, PROBE_TIMEOUT_MS } from './serviceProbe.js';

type Answer = { status: number; body: unknown } | 'unreachable';

/** A fetch answering by URL, recording each call's timeout signal. */
function fetchFor(answers: Record<string, Answer>) {
  const timeouts: number[] = [];
  const spy = vi.spyOn(AbortSignal, 'timeout');
  const fetchFn = vi.fn((url: string, init?: { signal?: AbortSignal }) => {
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    timeouts.push(...spy.mock.calls.splice(0).map(([ms]) => ms));
    const answer = answers[url] as Answer | undefined;
    if (!answer || answer === 'unreachable')
      return Promise.reject(new TypeError('fetch failed'));
    return Promise.resolve({
      status: answer.status,
      json: () =>
        typeof answer.body === 'string'
          ? Promise.reject(new SyntaxError('not JSON'))
          : Promise.resolve(answer.body),
    });
  });
  return { fetchFn: fetchFn as unknown as Fetch, fetchSpy: fetchFn, timeouts };
}

const URL_ = 'http://svc.test';

describe('checkService', () => {
  it('is reachable with the version from a 2xx /status, without asking /health', async () => {
    const { fetchFn, fetchSpy, timeouts } = fetchFor({
      [`${URL_}/status`]: { status: 200, body: { version: '1.2.3' } },
    });
    expect(await checkService(fetchFn, URL_)).toEqual({
      url: URL_,
      reachable: true,
      version: '1.2.3',
    });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(timeouts).toEqual([PROBE_TIMEOUT_MS]);
  });

  it('falls back to /health when /status answers non-2xx or not JSON', async () => {
    for (const status of [
      { status: 503, body: { status: 'unhealthy' } },
      { status: 200, body: 'not json' },
    ]) {
      const { fetchFn } = fetchFor({
        [`${URL_}/status`]: status,
        [`${URL_}/health`]: { status: 200, body: {} },
      });
      expect(await checkService(fetchFn, URL_)).toEqual({
        url: URL_,
        reachable: true,
      });
    }
  });

  it('is unreachable when neither endpoint answers a 2xx JSON object', async () => {
    const { fetchFn, fetchSpy } = fetchFor({
      [`${URL_}/status`]: 'unreachable',
      [`${URL_}/health`]: { status: 404, body: { error: 'nope' } },
    });
    expect(await checkService(fetchFn, URL_)).toEqual({
      url: URL_,
      reachable: false,
    });
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it('drops a version that is not a string', async () => {
    const { fetchFn } = fetchFor({
      [`${URL_}/status`]: { status: 200, body: { version: 3 } },
    });
    expect(await checkService(fetchFn, URL_)).toEqual({
      url: URL_,
      reachable: true,
    });
  });
});
