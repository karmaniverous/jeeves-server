/**
 * Downloads a file over HTTPS, following redirects. Plain JavaScript,
 * because it runs at postinstall, before (and without) any TypeScript
 * tooling.
 */

import fs from 'node:fs';
import https from 'node:https';
import { URL } from 'node:url';

/**
 * Download a URL to a file.
 *
 * @param {string} url - The URL.
 * @param {string} dest - The file to write.
 * @param {typeof https.get} get - Sends the request.
 * @returns {Promise<void>} Settles when the file is written.
 */
export function download(url, dest, get = https.get) {
  return new Promise((resolve, reject) => {
    const follow = (from) => {
      get(from, (res) => {
        const { statusCode, headers } = res;
        if (statusCode >= 300 && statusCode < 400 && headers.location) {
          // An unread reply holds its connection open, and npm waits for it.
          res.resume();
          follow(new URL(headers.location, from).href);
          return;
        }
        if (statusCode !== 200) {
          res.resume();
          reject(new Error(`HTTP ${String(statusCode)} downloading PlantUML`));
          return;
        }
        const file = fs.createWriteStream(dest);
        res.pipe(file);
        file.on('finish', () => {
          file.close();
          resolve();
        });
        file.on('error', reject);
      }).on('error', reject);
    };
    follow(url);
  });
}
