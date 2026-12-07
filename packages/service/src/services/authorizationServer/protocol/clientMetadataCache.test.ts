// @vitest-environment node
import { describe, expect, it } from 'vitest';

import {
  cacheLifetimeSeconds,
  createClientMetadataCache,
} from './clientMetadataCache.js';
import type { ClientMetadata } from './schemas.js';

const metadata = (id: string): ClientMetadata => ({
  client_id: id,
  redirect_uris: ['https://a.example/cb'],
});
const headers = (cacheControl: string, age?: string) =>
  new Headers({ 'cache-control': cacheControl, ...(age ? { age } : {}) });

describe('cacheLifetimeSeconds', () => {
  it.each([
    ['max-age=60', undefined, 60],
    ['public, max-age=60', undefined, 60],
    ['MAX-AGE=60', undefined, 60],
    ['max-age=60', '20', 40],
    ['max-age=60', '90', 0],
    ['max-age=999999', undefined, 3600],
    ['no-store, max-age=60', undefined, 0],
    ['no-cache, max-age=60', undefined, 0],
    ['private, max-age=60', undefined, 0],
    ['max-age=abc', undefined, 0],
    ['', undefined, 0],
  ])('%s with Age %s → %s', (cacheControl, age, seconds) => {
    expect(cacheLifetimeSeconds(headers(cacheControl, age), 3600)).toBe(
      seconds,
    );
  });
});

describe('createClientMetadataCache', () => {
  it('keeps a document until its lifetime ends', () => {
    const cache = createClientMetadataCache();
    cache.set('a', metadata('a'), headers('max-age=10'), 1000);
    expect(cache.get('a', 10_999)).toEqual(metadata('a'));
    expect(cache.get('a', 11_000)).toBeUndefined();
    expect(cache.get('a', 1000)).toBeUndefined();
  });

  it('keeps nothing the headers forbid, and forgets an earlier copy', () => {
    const cache = createClientMetadataCache();
    cache.set('a', metadata('a'), headers('max-age=10'), 0);
    cache.set('a', metadata('a'), headers('no-store'), 0);
    expect(cache.get('a', 1)).toBeUndefined();
  });

  it('caps the lifetime at maxSeconds', () => {
    const cache = createClientMetadataCache({ maxSeconds: 5 });
    cache.set('a', metadata('a'), headers('max-age=60'), 0);
    expect(cache.get('a', 4_999)).toBeDefined();
    expect(cache.get('a', 5_000)).toBeUndefined();
  });

  it('drops the oldest entry past maxEntries', () => {
    const cache = createClientMetadataCache({ maxEntries: 2 });
    for (const id of ['a', 'b', 'c'])
      cache.set(id, metadata(id), headers('max-age=60'), 0);
    expect(cache.get('a', 1)).toBeUndefined();
    expect(cache.get('b', 1)).toBeDefined();
    expect(cache.get('c', 1)).toBeDefined();
  });

  it('refuses limits out of range', () => {
    expect(() => createClientMetadataCache({ maxEntries: 0 })).toThrow();
  });
});
