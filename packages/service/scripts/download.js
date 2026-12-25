/**
 * Downloads a file, following redirects. Plain JavaScript, because it runs
 * at postinstall, before (and without) any TypeScript tooling.
 */

import fs from 'node:fs';

/** How long a download may take, ms. */
const TIMEOUT_MS = 15 * 60_000;

/**
 * Download a URL to a file. A download that fails leaves the file as it was.
 *
 * @param {string} url - The URL.
 * @param {string} dest - The file to write.
 * @param {number} timeoutMs - How long it may take.
 * @returns {Promise<void>} Settles when the file is written.
 */
export async function download(url, dest, timeoutMs = TIMEOUT_MS) {
  const { AbortSignal, fetch } = globalThis;
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) {
    await res.body?.cancel();
    throw new Error(`HTTP ${String(res.status)} from ${url}`);
  }
  const partial = `${dest}.partial`;
  try {
    // Settles only once the file is closed, so it can be moved or removed.
    await fs.promises.writeFile(partial, res.body);
    fs.renameSync(partial, dest);
  } catch (error) {
    // A body left unread would hold the process open.
    await res.body.cancel().catch(() => undefined);
    throw error;
  } finally {
    fs.rmSync(partial, { force: true });
  }
}
