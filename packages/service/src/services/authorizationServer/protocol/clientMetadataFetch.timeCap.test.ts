import { describe, expect, it, vi } from 'vitest';

import { createClientMetadataCache } from './clientMetadataCache.js';
import { fetchClientMetadata } from './clientMetadataFetch.js';
import type { FetchLike } from './httpsFetch.js';

const clientId = 'https://claude.ai/oauth/claude-client.json';

/** The refusal reason of a fetch with `timeoutMs: 20`, or `ok`. */
async function refusal(fetch: FetchLike): Promise<string> {
  const result = await fetchClientMetadata(clientId, {
    allow: ['https://claude.ai/oauth/'],
    fetch,
    cache: createClientMetadataCache(),
    timeoutMs: 20,
  });
  return result.ok ? 'ok' : result.reason;
}

/** A fetch that answers every request with `make()`. */
const fetchAnswering = (make: () => Response) =>
  vi.fn<FetchLike>(() => Promise.resolve(make()));

describe('fetchClientMetadata: the time cap', () => {
  it(
    'refuses a body that is still streaming after timeoutMs',
    {
      meta: {
        harm: 'outage',
        catches:
          'A client document that never ends keeps the sign-in waiting for good.',
      },
    },
    async () => {
      // A transport whose body ignores the abort signal: the cap still holds.
      const endless = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('{"client_id":'));
        },
      });
      const fetch = fetchAnswering(
        () => new Response(endless, { status: 200 }),
      );
      expect(await refusal(fetch)).toBe('timeout');
    },
  );
});
