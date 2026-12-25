/**
 * The postinstall download ends when the file is written: a redirect's reply
 * left unread kept the process, and `npm install` with it, waiting.
 */

import { execFile } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { URL } from 'node:url';
import { promisify } from 'node:util';

import { afterAll, beforeAll, expect, it } from 'vitest';

let server;
let dir;
beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'download-'));
  server = http.createServer((req, res) => {
    if (req.url === '/moved') {
      res.writeHead(302, { location: '/file' });
      res.end('moved');
    } else if (req.url === '/file') res.end('the jar');
    else if (req.url === '/loop') {
      res.writeHead(302, { location: '/loop' }).end();
    } else if (req.url === '/cut') {
      res.writeHead(200, { 'content-length': '1000' });
      res.write('part', () => res.destroy());
    } else if (req.url === '/reset') {
      res.writeHead(200, { 'content-length': '1000' });
      res.write('part', () => res.socket.resetAndDestroy());
    } else if (req.url === '/stall') {
      res.writeHead(200, { 'content-length': '1000' });
      res.write('part');
    } else res.writeHead(404).end('no such file');
  });
  // Longer than a test may take: only the client can end a connection.
  server.keepAliveTimeout = 120_000;
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
});
afterAll(() => {
  server.closeAllConnections();
  server.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

/** Downloads in a process of its own, which has to end by itself. */
const run = (from, dest, timeoutMs = 9_000) =>
  promisify(execFile)(
    process.execPath,
    [
      '--input-type=module',
      '--eval',
      `const { download } = await import(process.argv[1]);
       await download(process.argv[2], process.argv[3], Number(process.argv[4])).catch(
         (error) => console.log(error.name),
       );`,
      new URL('download.js', import.meta.url).href,
      `http://127.0.0.1:${String(server.address().port)}${from}`,
      dest,
      String(timeoutMs),
    ],
    { timeout: 10_000 },
  );

it('follows a redirect, writes the file and ends', async () => {
  const dest = path.join(dir, 'followed');
  await run('/moved', dest);
  expect(fs.readFileSync(dest, 'utf8')).toBe('the jar');
}, 15_000);

it.each([
  ['/missing', 'Error'],
  ['/cut', 'TypeError'],
  ['/reset', 'TypeError'],
  ['/loop', 'TypeError'],
  ['/stall', 'TimeoutError', 1_000],
])(
  'refuses a failed download (%s), leaves the file as it was and ends',
  async (from, name, timeoutMs) => {
    const dest = path.join(dir, 'kept');
    fs.writeFileSync(dest, 'the old jar');
    const { stdout } = await run(from, dest, timeoutMs);
    expect(stdout).toBe(`${name}\n`);
    expect(fs.readFileSync(dest, 'utf8')).toBe('the old jar');
    expect(fs.existsSync(`${dest}.partial`)).toBe(false);
  },
  15_000,
);

it('ends at once when the file cannot be written, though the reply goes on', async () => {
  const dest = path.join(dir, 'no such folder', 'jar');
  const { stdout } = await run('/stall', dest, 60_000);
  expect(stdout).toBe('Error\n');
}, 15_000);
