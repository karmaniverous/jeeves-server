// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { readBoundedBody } from './boundedBody.js';

/** A response streaming the given chunks, counting the chunks read. */
function streamed(chunks: string[], headers: HeadersInit = {}) {
  let cancelled = false;

  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      const next = chunks.shift();
      if (next === undefined) controller.close();
      else controller.enqueue(encoder.encode(next));
    },
    cancel() {
      cancelled = true;
    },
  });
  return {
    response: new Response(body, { headers }),
    cancelled: () => cancelled,
  };
}

describe('readBoundedBody', () => {
  it('reads a body within the limit', async () => {
    const { response } = streamed(['ab', 'cd']);
    const body = await readBoundedBody(response, 4);
    expect(new TextDecoder().decode(body)).toBe('abcd');
  });

  it('stops and cancels once a streamed body passes the limit', async () => {
    const { response, cancelled } = streamed(['ab', 'cd', 'e', 'never']);
    expect(await readBoundedBody(response, 4)).toBeUndefined();
    expect(cancelled()).toBe(true);
  });

  it('refuses a declared length over the limit before reading', async () => {
    // The stream itself is small: only the declared length refuses it.
    const { response, cancelled } = streamed(['ab'], {
      'content-length': '5',
    });
    expect(await readBoundedBody(response, 4)).toBeUndefined();
    expect(cancelled()).toBe(true);
  });

  it('reads an empty body', async () => {
    const body = await readBoundedBody(new Response(null), 4);
    expect(body).toEqual(new Uint8Array());
  });
});
