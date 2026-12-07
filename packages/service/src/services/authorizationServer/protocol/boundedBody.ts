/**
 * `readBoundedBody`: read a `Response` body up to a byte limit, stopping (and cancelling the stream) as soon as it would pass the limit.
 *
 * Reads the stream only. A declared `Content-Length` over the limit is
 * refused before any byte is read.
 *
 * @packageDocumentation
 */

/**
 * Read a body of at most `maxBytes`.
 *
 * @param response - The response to read.
 * @param maxBytes - The most bytes accepted.
 * @returns The body, or `undefined` when it is larger than `maxBytes`.
 */
export async function readBoundedBody(
  response: Response,
  maxBytes: number,
): Promise<Uint8Array | undefined> {
  const declared = Number(response.headers.get('content-length') ?? NaN);
  if (declared > maxBytes) {
    await response.body?.cancel();
    return undefined;
  }
  if (!response.body) return new Uint8Array();
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      return undefined;
    }
    chunks.push(value);
  }
  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}
