/**
 * Downloads a file over HTTPS, following redirects. Plain JavaScript,
 * because it runs at postinstall, before (and without) any TypeScript
 * tooling.
 */

import { once } from 'node:events';
import fs from 'node:fs';
import https from 'node:https';
import { pipeline } from 'node:stream/promises';
import { URL } from 'node:url';

/** How many redirects are followed. */
const MAX_REDIRECTS = 5;

/**
 * Download a URL to a file. A download that fails leaves the file as it was.
 *
 * @param {string} url - The URL.
 * @param {string} dest - The file to write.
 * @param {typeof https.get} get - Sends the request.
 * @returns {Promise<void>} Settles when the file is written.
 */
export async function download(url, dest, get = https.get) {
  let from = url;
  for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects += 1) {
    const [res] = await once(get(from), 'response');
    const { statusCode, headers } = res;
    if (statusCode === 200) {
      const partial = `${dest}.partial`;
      try {
        await pipeline(res, fs.createWriteStream(partial));
        fs.renameSync(partial, dest);
      } finally {
        fs.rmSync(partial, { force: true });
      }
      return;
    }
    // An unread reply holds its connection open, and npm waits for it.
    res.resume();
    if (!headers.location)
      throw new Error(`HTTP ${String(statusCode)} from ${from}`);
    from = new URL(headers.location, from).href;
  }
  throw new Error(`more than ${String(MAX_REDIRECTS)} redirects from ${url}`);
}
