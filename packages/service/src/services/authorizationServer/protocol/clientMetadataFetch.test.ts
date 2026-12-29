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
    'https://10.0.0.1/c.json',
    'https://[::1]/c.json',
    'https://169.254.169.254/c.json',
  ])(
    'refuses the allow-listed non-public literal %s, fetching nothing',
    {
      meta: {
        harm: 'access',
        catches:
          'Someone can have the server fetch an address inside its own network.',
      },
    },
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
  it.each([300, 301, 302, 307, 308])(
    'refuses a %s redirect',
    {
      meta: {
        harm: 'access',
        catches:
          "A redirect leads the server's fetch to an address inside its own network.",
      },
    },
    async (status) => {
      const fetch = fetchAnswering(
        () => new Response(null, { status, headers: { location: '/x' } }),
      );
      expect(await fetchWith(fetch)).toEqual({
        ok: false,
        reason: 'redirect',
        message: `redirect (${String(status)})`,
        status,
      });
    },
  );

  it(
    'refuses a body over maxBytes',
    {
      meta: {
        harm: 'outage',
        catches: "A huge or endless client document fills the server's memory.",
      },
    },
    async () => {
      const big = { ...doc, client_name: 'x'.repeat(200) };
      expect(
        refusal(await fetchWith(fetchAnswering(json(big)), { maxBytes: 100 })),
      ).toBe('too_large');
    },
  );

  it.each<[string, Error]>([
    ['thrown', new AddressRefusedError('evil.example')],
    [
      'as a cause',
      new TypeError('fetch failed', { cause: new AddressRefusedError('x') }),
    ],
  ])(
    'refuses a non-public address the transport reports (%s)',
    {
      meta: {
        harm: 'access',
        catches:
          'The server reads a reply from an address inside its own network.',
      },
    },
    async (_n, error) => {
      const fetch = vi.fn<FetchLike>(() => Promise.reject(error));
      expect(refusal(await fetchWith(fetch))).toBe('address_refused');
    },
  );
});

describe('fetchClientMetadata: the document', () => {
  it.each([
    ['another URL', 'https://claude.ai/oauth/other.json'],
    [
      'the same URL in another case',
      'https://claude.ai/oauth/CLAUDE-client.json',
    ],
  ])(
    'refuses a document whose client_id is %s',
    {
      meta: {
        harm: 'access',
        catches: "A document hosted by one app is accepted as another's.",
      },
    },
    async (_n, id) => {
      const fetch = fetchAnswering(json({ ...doc, client_id: id }));
      expect(refusal(await fetchWith(fetch))).toBe('client_id_mismatch');
    },
  );
});
