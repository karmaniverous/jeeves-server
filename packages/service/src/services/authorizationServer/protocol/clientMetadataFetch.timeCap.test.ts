// @vitest-environment node
/**
 * The CIMD fetch's time cap (spec §8.2: "size and time capped"): timeoutMs
 * bounds the whole fetch, the body included, whatever the transport does.
 */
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
  it('refuses a transport that ignores the signal and never answers', async () => {
    const fetch = vi.fn<FetchLike>(
      () => new Promise<Response>(() => undefined),
    );
    expect(await refusal(fetch)).toBe('timeout');
  });

  it('discards the body of an answer that arrives after the cap', async () => {
    let cancelled = false;
    const fetch = vi.fn<FetchLike>(
      () =>
        new Promise((resolve) => {
          setTimeout(() => {
            const body = new ReadableStream({
              cancel() {
                cancelled = true;
              },
            });
            resolve(new Response(body, { status: 200 }));
          }, 40);
        }),
    );
    expect(await refusal(fetch)).toBe('timeout');
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(cancelled).toBe(true);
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
    expect(await refusal(fetch)).toBe('timeout');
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
    expect(await refusal(fetch)).toBe('timeout');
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
      expect(await refusal(fetch)).toBe(reason);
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
    expect(await refusal(fetch)).toBe('timeout');
  });
});
