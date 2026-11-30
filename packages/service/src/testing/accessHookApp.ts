/**
 * The access-hook test app: the real hook on a child scope of catalog
 * routes, as in production, with echo handlers that report what the hook
 * recorded on the request. The hook is passed in, so a test file can mock
 * the config before importing it.
 *
 * @packageDocumentation
 */

import cookie from '@fastify/cookie';
import type { FastifyInstance, FastifyRequest } from 'fastify';

import { testApp } from './testApp.js';

/** The hook module's exports the app needs. */
export interface AccessHookModule {
  addAccessHook: (app: FastifyInstance) => void;
  isAdmin: (request: FastifyRequest) => boolean;
}

/**
 * Build and ready the app.
 *
 * @param hook - `addAccessHook` and `isAdmin`, imported after mocks.
 * @returns The app; close it after the tests.
 */
export async function accessHookApp({
  addAccessHook,
  isAdmin,
}: AccessHookModule): Promise<FastifyInstance> {
  const echo = (request: FastifyRequest) => ({
    access: request.access ?? null,
    accessMode: request.accessMode ?? null,
    authSeed: request.authSeed ?? null,
    insiderEmail: request.insiderEmail ?? null,
    keyAge: request.keyAge,
    authMatchedPath: request.authMatchedPath,
    admin: isAdmin(request),
  });
  const app = testApp();
  await app.register(cookie);
  // As production: the hook guards a child scope of catalog routes only.
  await app.register((child, _options, done) => {
    addAccessHook(child);
    child.get('/api/auth/status', echo);
    child.get('/insider-key', echo);
    child.post('/event', echo);
    child.get('/api/file/*', echo);
    child.get('/api/path/*', echo);
    child.post('/api/util/share-for', echo);
    child.get('/config', echo);
    child.get('/not-an-entry', echo);
    done();
  });
  app.get('/browse/*', echo);
  await app.ready();
  return app;
}
