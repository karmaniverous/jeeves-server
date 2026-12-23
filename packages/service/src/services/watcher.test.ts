/**
 * Tests for the watcher access helpers: client construction at the
 * core-resolved URL, the watcher path form, and the reading of failed
 * calls (answered or not, the transport error behind it).
 *
 * @packageDocumentation
 */

import { WatcherError } from '@karmaniverous/jeeves-watcher-sdk';
import { describe, expect, it, vi } from 'vitest';

const createWatcherClient = vi.hoisted(() => vi.fn(() => ({ marker: 1 })));

vi.mock('@karmaniverous/jeeves', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getServiceUrl: (name: string) => `http://${name}.test:1936`,
}));
const config = vi.hoisted((): { watcherApiKey?: string } => ({}));
vi.mock('../config/index.js', () => ({ getConfig: () => config }));
vi.mock('@karmaniverous/jeeves-watcher-sdk', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  createWatcherClient,
}));

const { toWatcherPath, watcherAnswered, watcherClient } =
  await import('./watcher.js');

const unreachable = new WatcherError({
  code: 'network_error',
  message: 'search request failed: fetch failed',
});

describe('watcherClient', () => {
  it('builds an SDK client at the watcher URL with the given budget', () => {
    expect(watcherClient(1234)).toEqual({ marker: 1 });
    expect(createWatcherClient).toHaveBeenCalledWith({
      baseUrl: 'http://watcher.test:1936',
      timeoutMs: 1234,
    });
  });

  it('sends watcherApiKey as its key when configured (T5)', () => {
    config.watcherApiKey = 'w-key';
    try {
      watcherClient(5);
      expect(createWatcherClient).toHaveBeenLastCalledWith({
        baseUrl: 'http://watcher.test:1936',
        timeoutMs: 5,
        apiKey: 'w-key',
      });
    } finally {
      delete config.watcherApiKey;
    }
  });
});

describe('toWatcherPath', () => {
  it.each([
    ['J:\\docs\\a.json', 'j:/docs/a.json'],
    ['/srv/docs/a.json', '/srv/docs/a.json'],
    ['j:/x', 'j:/x'],
  ])('maps %s to %s', (input, expected) => {
    expect(toWatcherPath(input)).toBe(expected);
  });
});

describe('watcherAnswered', () => {
  it.each([
    [
      'an HTTP error',
      new WatcherError({ code: 'http_500', message: 'x', status: 500 }),
      true,
    ],
    [
      'a bad 2xx body',
      new WatcherError({ code: 'invalid_response', message: 'x', status: 200 }),
      true,
    ],
    [
      'a refused request',
      new WatcherError({ code: 'invalid_request', message: 'x' }),
      true,
    ],
    ['a network failure', unreachable, false],
    ['a timeout', new WatcherError({ code: 'timeout', message: 'x' }), false],
    ['a non-SDK error', new Error('x'), false],
  ])('is %s answered: %s', (_label, err, expected) => {
    expect(watcherAnswered(err)).toBe(expected);
  });
});
