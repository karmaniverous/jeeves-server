// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

import { createClientMetadataCache } from './clientMetadataCache.js';
import {
  type ClientMetadataResult,
  fetchClientMetadata,
} from './clientMetadataFetch.js';
import { AddressRefusedError, type FetchLike } from './httpsFetch.js';

const clientId = 'https://claude.ai/oauth/claude-client.json';
const allow = ['https://claude.ai/oauth/'];
const doc = {
  client_id: clientId,
  client_name: 'Claude',
  redirect_uris: ['https://claude.ai/api/mcp/auth_callback'],
};

/** A fetch that answers every request with `make()`. */
const fetchAnswering = (make: () => Response | Promise<Response>) =>
  vi.fn<FetchLike>(() => Promise.resolve(make()));

const json =
  (body: unknown, headers: HeadersInit = {}) =>
  () =>
    new Response(JSON.stringify(body), { status: 200, headers });

/** Call with a fresh cache unless one is given. */
const fetchWith = (
  fetch: FetchLike,
  options: {
    id?: string;
    allow?: string[];
    maxBytes?: number;
    timeoutMs?: number;
    cache?: ReturnType<typeof createClientMetadataCache>;
    now?: () => number;
  } = {},
) =>
  fetchClientMetadata(options.id ?? clientId, {
    allow: options.allow ?? allow,
    fetch,
    cache: options.cache ?? createClientMetadataCache(),
    ...(options.maxBytes ? { maxBytes: options.maxBytes } : {}),
    ...(options.timeoutMs ? { timeoutMs: options.timeoutMs } : {}),
    ...(options.now ? { now: options.now } : {}),
  });

const refusal = (result: ClientMetadataResult) =>
  result.ok ? 'ok' : result.reason;

describe('fetchClientMetadata: before any request', () => {
  it.each([
    [
      'a look-alike host',
      'https://claude.ai.evil.example/oauth/claude-client.json',
    ],
    ['a sibling path', 'https://claude.ai/oauthx/claude-client.json'],
    ['another host', 'https://evil.example/oauth/claude-client.json'],
  ])('refuses %s as not allowed, fetching nothing', async (_name, id) => {
    const fetch = fetchAnswering(json(doc));
    expect(refusal(await fetchWith(fetch, { id }))).toBe('not_allowed');
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([
    ['http', 'http://claude.ai/oauth/claude-client.json'],
    ['no path', 'https://claude.ai'],
    ['only the root path', 'https://claude.ai/'],
    ['a query', `${clientId}?x=1`],
    ['a fragment', `${clientId}#x`],
    ['user info', 'https://u@claude.ai/oauth/claude-client.json'],
    ['dot segments', 'https://claude.ai/oauth/a/../claude-client.json'],
    ['a non-canonical host', 'https://CLAUDE.ai/oauth/claude-client.json'],
    ['not a URL', 'claude'],
  ])('refuses a client_id with %s, fetching nothing', async (_name, id) => {
    const fetch = fetchAnswering(json(doc));
    expect(
      refusal(await fetchWith(fetch, { id, allow: ['https://claude.ai/'] })),
    ).toBe('invalid_client_id');
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([
    'https://10.0.0.1/c.json',
    'https://[::1]/c.json',
    'https://169.254.169.254/c.json',
  ])(
    'refuses the allow-listed non-public literal %s, fetching nothing',
    async (id) => {
      const fetch = fetchAnswering(json(doc));
      const origin = new URL(id).origin;
      expect(
        refusal(await fetchWith(fetch, { id, allow: [`${origin}/`] })),
      ).toBe('address_refused');
      expect(fetch).not.toHaveBeenCalled();
    },
  );
});

describe('fetchClientMetadata: the request', () => {
  it('asks for JSON, never follows redirects, and is time-limited', async () => {
    const fetch = fetchAnswering(json(doc));
    await fetchWith(fetch);
    expect(fetch).toHaveBeenCalledWith(clientId, {
      headers: { accept: 'application/json' },
      redirect: 'manual',
      signal: expect.any(AbortSignal) as AbortSignal,
    });
  });

  it.each([300, 301, 302, 307, 308])(
    'refuses a %s redirect',
    async (status) => {
      const fetch = fetchAnswering(
        () => new Response(null, { status, headers: { location: '/x' } }),
      );
      expect(refusal(await fetchWith(fetch))).toBe('redirect');
    },
  );

  it.each([201, 204, 404, 500])('refuses status %s', async (status) => {
    const fetch = fetchAnswering(
      () => new Response(status === 204 ? null : '{}', { status }),
    );
    expect(refusal(await fetchWith(fetch))).toBe('http_status');
  });

  it('refuses a body over maxBytes', async () => {
    const big = { ...doc, client_name: 'x'.repeat(200) };
    expect(
      refusal(await fetchWith(fetchAnswering(json(big)), { maxBytes: 100 })),
    ).toBe('too_large');
  });

  it('refuses an answer that takes longer than timeoutMs', async () => {
    const fetch = vi.fn<FetchLike>(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init.signal.addEventListener('abort', () => {
            reject(init.signal.reason as Error);
          });
        }),
    );
    expect(refusal(await fetchWith(fetch, { timeoutMs: 20 }))).toBe('timeout');
  });

  it('refuses a body whose response arrives after timeoutMs', async () => {
    // The signal has fired before the body read starts, and the body never
    // sends a byte.
    const fetch = vi.fn<FetchLike>(
      () =>
        new Promise((resolve) => {
          setTimeout(() => {
            resolve(new Response(new ReadableStream(), { status: 200 }));
          }, 60);
        }),
    );
    expect(refusal(await fetchWith(fetch, { timeoutMs: 20 }))).toBe('timeout');
  });

  it.each([
    ['a redirect', 302, 'redirect'],
    ['another status', 404, 'http_status'],
    ['a late answer', 200, 'timeout'],
  ])(
    'refuses %s whose body never finishes cancelling',
    async (_name, status, reason) => {
      const fetch = vi.fn<FetchLike>(
        () =>
          new Promise((resolve) => {
            const body = new ReadableStream({
              cancel: () => new Promise<void>(() => undefined),
            });
            const respond = () => {
              resolve(new Response(body, { status }));
            };
            if (reason === 'timeout') setTimeout(respond, 60);
            else respond();
          }),
      );
      expect(refusal(await fetchWith(fetch, { timeoutMs: 20 }))).toBe(reason);
    },
  );

  it('refuses a body that is still streaming after timeoutMs', async () => {
    // A transport whose body ignores the abort signal: the cap still holds.
    const endless = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('{"client_id":'));
      },
    });
    const fetch = fetchAnswering(() => new Response(endless, { status: 200 }));
    expect(refusal(await fetchWith(fetch, { timeoutMs: 20 }))).toBe('timeout');
  });

  it.each<[string, Error]>([
    ['thrown', new AddressRefusedError('evil.example')],
    [
      'as a cause',
      new TypeError('fetch failed', { cause: new AddressRefusedError('x') }),
    ],
  ])(
    'refuses a non-public address the transport reports (%s)',
    async (_n, error) => {
      const fetch = vi.fn<FetchLike>(() => Promise.reject(error));
      expect(refusal(await fetchWith(fetch))).toBe('address_refused');
    },
  );

  it('refuses a network failure', async () => {
    const fetch = vi.fn<FetchLike>(() =>
      Promise.reject(new Error('ECONNRESET')),
    );
    expect(await fetchWith(fetch)).toEqual({
      ok: false,
      reason: 'network',
      message: 'Error: ECONNRESET',
    });
  });
});

describe('fetchClientMetadata: the document', () => {
  it('returns the parsed metadata', async () => {
    const result = await fetchWith(fetchAnswering(json(doc)));
    expect(result).toEqual({ ok: true, metadata: doc });
  });

  it.each([
    ['not JSON', () => new Response('<html>', { status: 200 })],
    [
      'not UTF-8',
      () => new Response(new Uint8Array([0xff, 0xfe]), { status: 200 }),
    ],
    ['no redirect URIs', json({ ...doc, redirect_uris: [] })],
    [
      'a confidential client',
      json({ ...doc, token_endpoint_auth_method: 'client_secret_basic' }),
    ],
  ])('refuses a body that is %s', async (_n, make) => {
    expect(refusal(await fetchWith(fetchAnswering(make)))).toBe(
      'invalid_metadata',
    );
  });

  it.each([
    ['another URL', 'https://claude.ai/oauth/other.json'],
    [
      'the same URL in another case',
      'https://claude.ai/oauth/CLAUDE-client.json',
    ],
  ])('refuses a document whose client_id is %s', async (_n, id) => {
    const fetch = fetchAnswering(json({ ...doc, client_id: id }));
    expect(refusal(await fetchWith(fetch))).toBe('client_id_mismatch');
  });
});

describe('fetchClientMetadata: caching', () => {
  it('reuses a document for its max-age, then fetches again', async () => {
    let now = 0;
    const cache = createClientMetadataCache();
    const fetch = fetchAnswering(json(doc, { 'cache-control': 'max-age=60' }));
    await fetchWith(fetch, { cache, now: () => now });
    now = 59_000;
    expect((await fetchWith(fetch, { cache, now: () => now })).ok).toBe(true);
    expect(fetch).toHaveBeenCalledTimes(1);
    now = 60_000;
    await fetchWith(fetch, { cache, now: () => now });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('checks the allow-list before the cache', async () => {
    const cache = createClientMetadataCache();
    const fetch = fetchAnswering(json(doc, { 'cache-control': 'max-age=60' }));
    await fetchWith(fetch, { cache });
    expect(refusal(await fetchWith(fetch, { cache, allow: [] }))).toBe(
      'not_allowed',
    );
  });

  it('caches nothing refused', async () => {
    const cache = createClientMetadataCache();
    const bad = { ...doc, client_id: 'https://claude.ai/oauth/x.json' };
    const fetch = fetchAnswering(json(bad, { 'cache-control': 'max-age=60' }));
    await fetchWith(fetch, { cache });
    await fetchWith(fetch, { cache });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('uses httpsFetch by default, whose DNS check refuses loopback', async () => {
    const result = await fetchClientMetadata('https://localhost/c.json', {
      allow: ['https://localhost/'],
    });
    expect(refusal(result)).toBe('address_refused');
  });
});
