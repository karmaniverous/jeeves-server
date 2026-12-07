/**
 * `readBoundedBody`: read a `Response` body up to a byte limit, stopping (and cancelling the stream) as soon as it would pass the limit.
 *
 * Reads the stream only. A declared `Content-Length` over the limit is
 * refused before any byte is read, and an abort signal stops the read even
 * when the stream itself ignores it.
 *
 * @packageDocumentation
 */

/**
 * Cancel a body without waiting for it: a source whose cancel never settles
 * must not hold a refusal or the time cap.
 *
 * @param body - The stream or its reader (nothing to do when absent).
 * @param reason - Passed to the source's cancel.
 */
export function discardBody(
  body: { cancel(reason?: unknown): Promise<void> } | null | undefined,
  reason?: unknown,
): void {
  void body?.cancel(reason).catch(() => undefined);
}

/**
 * Read a body of at most `maxBytes`.
 *
 * @param response - The response to read.
 * @param maxBytes - The most bytes accepted.
 * @param signal - Stops the read: the stream is cancelled and the reason thrown.
 * @returns The body, or `undefined` when it is larger than `maxBytes`.
 * @throws The signal's reason when it aborts before the body is read.
 */
export async function readBoundedBody(
  response: Response,
  maxBytes: number,
  signal?: AbortSignal,
): Promise<Uint8Array | undefined> {
  const declared = Number(response.headers.get('content-length') ?? NaN);
  if (declared > maxBytes) {
    discardBody(response.body);
    return undefined;
  }
  if (!response.body) return new Uint8Array();
  // A signal that has already fired never calls its listener: stop now.
  if (signal?.aborted) {
    discardBody(response.body, signal.reason);
    signal.throwIfAborted();
  }
  const reader = response.body.getReader();
  const stop = () => {
    discardBody(reader, signal?.reason);
  };
  signal?.addEventListener('abort', stop, { once: true });
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      // A cancel ends the read as `done`: tell it from a complete body.
      signal?.throwIfAborted();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        discardBody(reader);
        return undefined;
      }
      chunks.push(value);
    }
  } finally {
    signal?.removeEventListener('abort', stop);
  }
  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}
