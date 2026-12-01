/**
 * `GET /api/raw/*` sandboxing (Decision 51): every reply carries
 * `X-Content-Type-Options: nosniff`; HTML, XHTML, SVG and XML also carry
 * `Content-Security-Policy: sandbox`, inline or downloaded (`download=1`
 * is otherwise unchanged).
 *
 * @packageDocumentation
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { type FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { catalogRoutes } from '../../testing/catalogRoutes.js';
import { testApp } from '../../testing/testApp.js';

const tmp = vi.hoisted(() => ({ dir: '' }));
vi.mock('../../config/index.js', () => ({ getConfig: () => ({ roots: {} }) }));
vi.mock('../../util/platform.js', () => ({
  getRoots: () => [],
  urlPathToFs: (reqPath: string) => {
    const [root, ...rest] = reqPath.split('/');
    return root === 'r' ? path.join(tmp.dir, ...rest) : null;
  },
}));

const { rawHandlers } = await import('./raw.js');

let app: FastifyInstance;

beforeAll(async () => {
  tmp.dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jeeves-raw-sandbox-'));
  for (const name of ['a.html', 'a.htm', 'a.xhtml', 'a.svg', 'a.xml'])
    fs.writeFileSync(path.join(tmp.dir, name), '<x onload="alert(1)"/>');
  for (const name of ['a.txt', 'a.json', 'a.png', 'a.pdf', 'a.bin'])
    fs.writeFileSync(path.join(tmp.dir, name), 'data');
  app = testApp();
  await app.register(catalogRoutes(rawHandlers));
  await app.ready();
});

afterAll(async () => {
  await app.close();
  fs.rmSync(tmp.dir, { recursive: true, force: true });
});

const get = (url: string) => app.inject({ url });

describe('raw sandboxing', () => {
  it.each(['a.html', 'a.htm', 'a.xhtml', 'a.svg', 'a.xml'])(
    'sandboxes %s, inline and downloaded',
    async (name) => {
      for (const query of ['', '?download=1']) {
        const res = await get(`/api/raw/r/${name}${query}`);
        expect(res.statusCode).toBe(200);
        expect(res.headers['x-content-type-options']).toBe('nosniff');
        expect(res.headers['content-security-policy']).toBe('sandbox');
      }
      const download = await get(`/api/raw/r/${name}?download=1`);
      expect(download.headers['content-disposition']).toMatch(/^attachment;/);
    },
  );

  it.each(['a.txt', 'a.json', 'a.png', 'a.pdf', 'a.bin'])(
    'sends %s with nosniff and no sandbox',
    async (name) => {
      const res = await get(`/api/raw/r/${name}`);
      expect(res.statusCode).toBe(200);
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers).not.toHaveProperty('content-security-policy');
    },
  );
});
