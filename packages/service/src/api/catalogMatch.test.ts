/**
 * Tests for matching a routed request to its server catalog entry: by the route Fastify matched, so percent-encoded URLs resolve to the entry they reach, with the decoded `*` value; any other route fails closed. And the one form of a route path (`normalizeWildcard`): one leading `/` dropped, empty segments collapsed, or refused on the file and folder operations.
 *
 * @packageDocumentation
 */

import { SERVER_CATALOG } from '@karmaniverous/jeeves-server-core';
import Fastify, { type FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { PLAIN_PATH_ENTRIES } from '../routes/api/contentRoute.js';
import {
  catalogEntryAt,
  matchCatalogRequest,
  normalizeWildcard,
} from './catalogMatch.js';

describe('catalogEntryAt', () => {
  it.each([
    ['GET', '/status', 'status'],
    ['HEAD', '/status', 'status'],
    ['POST', '/config/apply', 'configApply'],
    ['GET', '/api/path/*', 'browse'],
    ['PUT', '/api/file/*', 'fileWrite'],
    ['GET', '/api/diagram/:type/:hash', 'diagram'],
  ])('%s %s -> %s', (method, url, name) => {
    expect(catalogEntryAt(method, url)).toBe(name);
  });

  it.each([
    ['GET', '/api/search'],
    ['GET', '/browse/*'],
    ['GET', '/api/path/x'],
    ['GET', undefined],
  ])('finds no entry for %s %s', (method, url) => {
    expect(catalogEntryAt(method, url)).toBeUndefined();
  });

  it('has one entry per catalog route', () => {
    for (const entry of SERVER_CATALOG.entries)
      expect(catalogEntryAt(entry.method, entry.path)).toBe(entry.name);
  });
});

describe('matchCatalogRequest', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    app = Fastify();
    app.setErrorHandler((error, _request, reply) =>
      reply.status(500).send({ error: (error as Error).message }),
    );
    await app.register((child, _options, done) => {
      const handler = (request: Parameters<typeof matchCatalogRequest>[0]) =>
        matchCatalogRequest(request);
      child.get('/api/path/*', handler);
      child.get('/config', handler);
      child.post('/config/apply', handler);
      child.get('/api/diagram/:type/:hash', handler);
      child.get('/not-an-entry', handler);
      done();
    });
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it.each([
    ['GET', '/config', { name: 'config' }],
    ['GET', '/%63onfig', { name: 'config' }],
    ['POST', '/%63onfig/%61pply', { name: 'configApply' }],
    ['GET', '/api/diagram/mermaid/%61b', { name: 'diagram' }],
    ['GET', '/api/path/', { name: 'browse', wildcard: '' }],
    ['GET', '/%61pi/path/j/a%20b', { name: 'browse', wildcard: 'j/a b' }],
    ['GET', '/api/path/j%2F..%2Fx', { name: 'browse', wildcard: 'j/../x' }],
    ['GET', '/api/path/j/%2525', { name: 'browse', wildcard: 'j/%25' }],
  ])('%s %s', async (method, url, expected) => {
    const res = await app.inject({
      method: method as 'GET',
      url,
      ...(method === 'POST' ? { payload: {} } : {}),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual(expected);
  });

  it('resolves HEAD to the GET entry', async () => {
    const res = await app.inject({ method: 'HEAD', url: '/%63onfig' });
    expect(res.statusCode).toBe(200);
  });

  it('fails closed on a route outside the catalog', async () => {
    const res = await app.inject('/not-an-entry');
    expect(res.statusCode).toBe(500);
    expect(res.json()).toEqual({
      error: 'Route outside the server catalog: GET /not-an-entry',
    });
  });
});

describe('PLAIN_PATH_ENTRIES', () => {
  it('holds every wildcard entry that writes, but those that change what exists', () => {
    // A new operation route must be listed, or a scoped caller's `d//…`
    // would fail the scope check (403) before its handler's 400 (#351
    // finding 34). These four edit a file or clear a cache in place.
    const inPlace = new Set([
      'fileWrite',
      'fileEdit',
      'fileMutate',
      'exportCacheClear',
    ]);
    const writing = SERVER_CATALOG.entries
      .filter((e) => e.path.endsWith('/*') && e.kind !== 'read')
      .map((e) => e.name)
      .filter((name) => !inPlace.has(name));
    expect([...PLAIN_PATH_ENTRIES].sort()).toEqual(writing.sort());
  });
});

describe('normalizeWildcard', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    app = Fastify();
    app.setErrorHandler((error, _request, reply) =>
      reply
        .status((error as { statusCode?: number }).statusCode ?? 500)
        .send({ code: (error as { code?: string }).code }),
    );
    await app.register((child, _options, done) => {
      const handler = (request: Parameters<typeof normalizeWildcard>[0]) => {
        normalizeWildcard(request);
        return { wildcard: (request.params as { '*'?: string })['*'] };
      };
      child.get('/api/path/*', handler);
      child.post('/api/delete/*', handler);
      child.get('/not-an-entry/*', handler);
      child.get('/config', handler);
      done();
    });
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it.each([
    ['/api/path/', ''],
    ['/api/path//', ''],
    ['/api/path/d/tmp', 'd/tmp'],
    ['/api/path//d/tmp', 'd/tmp'],
    ['/api/path/d//tmp/x', 'd/tmp/x'],
    ['/api/path//d//tmp//x', 'd/tmp/x'],
    ['/api/path/d/tmp///x/', 'd/tmp/x/'],
    ['/not-an-entry/d//x', 'd/x'],
  ])('reads %s as %j', async (url, wildcard) => {
    const res = await app.inject(url);
    expect(res.json()).toEqual({ wildcard });
  });

  it.each(['/api/path///d/tmp', '/api/path////d'])(
    'refuses %s: a path that still starts with / (400)',
    async (url) => {
      const res = await app.inject(url);
      expect(res.statusCode).toBe(400);
      expect(res.json()).toEqual({ code: 'SERVER_INVALID_PATH' });
    },
  );

  it.each(['/api/delete/d//tmp', '/api/delete/d/tmp//x'])(
    'refuses %s on an operation (400)',
    async (url) => {
      const res = await app.inject({ method: 'POST', url, payload: {} });
      expect(res.statusCode).toBe(400);
      expect(res.json()).toEqual({ code: 'SERVER_INVALID_PATH' });
    },
  );

  it('takes an operation path spelt plainly, one leading / aside', async () => {
    for (const url of ['/api/delete/d/tmp/x', '/api/delete//d/tmp/x']) {
      const res = await app.inject({ method: 'POST', url, payload: {} });
      expect(res.json()).toEqual({ wildcard: 'd/tmp/x' });
    }
  });

  it('leaves a wildcard route without a `*` value alone', () => {
    // Fastify always sets it; a request built by hand may not.
    for (const params of [undefined, {}]) {
      const request = {
        method: 'GET',
        routeOptions: { url: '/api/path/*' },
        params,
      } as unknown as Parameters<typeof normalizeWildcard>[0];
      expect(() => {
        normalizeWildcard(request);
      }).not.toThrow();
      expect(request.params).toEqual(params);
    }
  });

  it('leaves a route without a wildcard alone', async () => {
    expect((await app.inject('/config')).json()).toEqual({});
  });
});
