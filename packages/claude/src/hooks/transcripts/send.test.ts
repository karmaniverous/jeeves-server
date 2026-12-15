import { describe, expect, it, vi } from 'vitest';

import { transcriptChunk } from '../../contracts/fixtures/index.js';
import type { HookFetch } from '../context.js';
import { EVENT_KEY_HEADER, sendChunk } from './send.js';

const chunk = transcriptChunk.valid.main;

/** A `fetch` answering with this status and body. */
const answering = (status: number, body: string) =>
  vi.fn<HookFetch>(() => Promise.resolve(new Response(body, { status })));

describe('sendChunk', () => {
  it('posts the chunk with the key locally, and is acknowledged on the transcript route', async () => {
    const fetch = answering(200, '{"matched":"claude-transcript"}');
    expect(
      await sendChunk(
        { publicUrl: 'https://j.example', key: 'k1', fetch },
        chunk,
      ),
    ).toEqual({ acked: true });
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe('https://j.example/event');
    expect(init).toMatchObject({
      method: 'POST',
      headers: { 'content-type': 'application/json', [EVENT_KEY_HEADER]: 'k1' },
    });
    expect(JSON.parse(init?.body as string)).toEqual(chunk);
  });

  it('sends no key in a cloud session', async () => {
    const fetch = answering(200, '{"matched":"claude-transcript"}');
    await sendChunk(
      { publicUrl: 'https://j.example', key: null, fetch },
      chunk,
    );
    expect(fetch.mock.calls[0][1]?.headers).toEqual({
      'content-type': 'application/json',
    });
  });

  it.each([
    ['another route', 200, '{"matched":"claude-record"}', 'unmatched'],
    ['no route', 200, '{"matched":null}', 'unmatched'],
    ['an answer that is not one', 200, 'not json', 'invalid'],
    ['an error status', 401, '{"error":"x"}', 401],
  ])('fails on %s', async (_, status, body, expected) => {
    expect(
      await sendChunk(
        {
          publicUrl: 'https://j.example',
          key: 'k',
          fetch: answering(status, body),
        },
        chunk,
      ),
    ).toEqual({ acked: false, status: expected });
  });

  it('fails as network when the request does', async () => {
    const fetch = vi.fn<HookFetch>(() => Promise.reject(new Error('down')));
    expect(
      await sendChunk(
        { publicUrl: 'https://j.example', key: 'k', fetch },
        chunk,
      ),
    ).toEqual({ acked: false, status: 'network' });
  });
});
