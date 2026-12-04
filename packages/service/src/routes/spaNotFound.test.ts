/**
 * The SPA's static assets and its not-found handler: an asset under `/app/`
 * refuses framing only when it is a page (`.html`, Decision 79); an
 * unmatched `GET` that still belongs to the SPA gets the shell, anything
 * else is a 404.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import Fastify, { type FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import type { SpaAccess } from '../auth/resolve.js';

const access = vi.hoisted((): { current: SpaAccess } => ({
  current: { type: 'insider', scopes: null },
}));
vi.mock('../auth/resolve.js', () => ({
  resolveSpaAccess: () => access.current,
}));
vi.mock('../config/index.js', () => ({
  getConfig: () => ({
    roots: {},
    authModes: ['keys'],
    branding: { name: 'Acme' },
  }),
}));

const { registerSpa } = await import('./spa.js');

const SHELL =
  '<!doctype html><html><head><title>Jeeves Server</title></head><body></body></html>';

let clientDir = '';
let app: FastifyInstance;

beforeAll(async () => {
  clientDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jeeves-spa-client-'));
  fs.writeFileSync(path.join(clientDir, 'index.html'), SHELL);
  fs.writeFileSync(path.join(clientDir, 'main.js'), 'console.log(1);');
  app = Fastify();
  await registerSpa(app, clientDir);
  await app.ready();
});

afterAll(async () => {
  await app.close();
  fs.rmSync(clientDir, { recursive: true, force: true });
});

describe('assets under /app/', () => {
  it('serves a script without the page framing headers', async () => {
    const res = await app.inject('/app/main.js');
    expect(res.statusCode).toBe(200);
    expect(res.body).toBe('console.log(1);');
    expect(res.headers['x-frame-options']).toBeUndefined();
    expect(res.headers['content-security-policy']).toBeUndefined();
  });

  it('serves the built shell as a page that refuses framing', async () => {
    const res = await app.inject('/app/index.html');
    expect(res.statusCode).toBe(200);
    expect(res.headers['x-frame-options']).toBe('DENY');
  });
});

describe('not-found handler', () => {
  it('serves the shell for an unmatched GET under /browse', async () => {
    const res = await app.inject('/browsearchive');
    expect(res.statusCode).toBe(200);
    expect(res.body).toBe(SHELL);
    expect(res.headers['x-frame-options']).toBe('DENY');
  });

  it('answers 404 for an unmatched request outside the SPA', async () => {
    const res = await app.inject('/no-such-route');
    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ message: 'Not found' });
  });
});
