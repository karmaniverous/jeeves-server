// @vitest-environment node
/**
 * The upload hooks on their own (Decision 53): an upload aborted mid-body ends its body parse with an error instead of leaving it waiting, and other routes' bodies pass untouched. Over a real socket, with the access hook's record set by a stand-in.
 */

import http from 'node:http';
import type { AddressInfo } from 'node:net';

import Fastify, { type FastifyInstance } from 'fastify';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { waitFor } from '../testing/waitFor.js';

vi.mock('../config/index.js', () => ({
  getConfig: () => ({ files: { uploadMaxMb: 1 } }),
}));

const { addUploadHook } = await import('./uploadRequest.js');

let app: FastifyInstance;
let errors: Error[];

beforeEach(async () => {
  errors = [];
  // Above the 1 MiB upload limit, so only the upload hooks can refuse.
  app = Fastify({ bodyLimit: 4 * 1024 * 1024 });
  app.addHook('onRequest', (request, _reply, done) => {
    // As the access hook records it.
    request.access = {
      entry: request.url === '/upload' ? 'fileUpload' : 'fileWrite',
      class: 'content+insider',
    };
    done();
  });
  addUploadHook(app);
  app.addContentTypeParser(
    'application/octet-stream',
    { parseAs: 'buffer' },
    (_request, body, done) => {
      done(null, body);
    },
  );
  app.setErrorHandler((error: Error, _request, reply) => {
    errors.push(error);
    return reply.send(error);
  });
  for (const url of ['/upload', '/other'])
    app.put(url, (request) => ({ size: (request.body as Buffer).length }));
  await app.listen({ port: 0, host: '127.0.0.1' });
});

afterEach(async () => {
  await app.close();
});

/**
 * Start a chunked PUT, send some bytes, then cut the connection.
 *
 * @param url - The URL path.
 */
function abortedUpload(url: string): void {
  const req = http.request({
    host: '127.0.0.1',
    port: (app.server.address() as AddressInfo).port,
    method: 'PUT',
    path: url,
    headers: { 'content-type': 'application/octet-stream' },
  });
  req.on('error', () => undefined);
  req.write(Buffer.alloc(1024), () => {
    setTimeout(() => req.destroy(), 50);
  });
}

it('ends an aborted upload’s body parse with an error', async () => {
  abortedUpload('/upload');
  await waitFor(() => {
    expect(errors.length).toBe(1);
  });
});

it('leaves another route’s body as it is', async () => {
  const res = await app.inject({
    method: 'PUT',
    url: '/other',
    headers: { 'content-type': 'application/octet-stream' },
    payload: Buffer.alloc(2 * 1024 * 1024),
  });
  expect(res.json()).toEqual({ size: 2 * 1024 * 1024 });
});
