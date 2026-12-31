/**
 * Test harness of the file and folder operation routes: a temporary content folder as root `j` (on Windows the drive roots hold it), the operation handlers registered as production does, the caller's access state set per app, the logged events and listing-cache drops captured. Each test file mocks `config/index.js`, `services/operationEvents.js` and `services/listingDetails.js` onto `pathOperations.mockState.ts`, then imports this module.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import type { FastifyInstance } from 'fastify';

import type { Identity } from '../../auth/credentials.js';
import { scopesAt } from '../../auth/scopeLevels.js';
import type { AccessMode, ResolvedScopes } from '../../config/types.js';
import { catalogRoutes } from '../../testing/catalogRoutes.js';
import { linkFolder as linkFolderAt } from '../../testing/folderLink.js';
import { testApp } from '../../testing/testApp.js';
import { fsPathToUrl, getRoots } from '../../util/platform.js';
import { fileCreateHandlers } from './fileCreate.js';
import { pathMoveRenameHandlers } from './pathMoveRename.js';
import { pathOperationHandlers } from './pathOperations.js';
import { harnessMocks } from './pathOperations.mockState.js';

export { harnessMocks };

/** The content folder of the current test. */
export let content = '';

/**
 * Make a fresh content folder (and the server's own files beside it) and
 * point the config at it.
 *
 * @returns The content folder.
 */
export function freshContent(): string {
  // The real path, so scopes written for it hold for links resolved into it
  // where the temp path has a Windows short name.
  const top = fs.realpathSync.native(
    fs.mkdtempSync(path.join(os.tmpdir(), 'jeeves-ops-')),
  );
  content = path.join(top, 'content');
  fs.mkdirSync(content);
  const server = path.join(top, 'server');
  fs.mkdirSync(server);
  fs.writeFileSync(path.join(server, 'config.json'), '{}');
  Object.assign(harnessMocks.config, {
    roots: { j: content },
    files: {
      createBase64MaxBytes: 1024 * 1024,
      uploadMaxMb: 50,
      copyMaxMb: 100,
    },
    configPath: path.join(server, 'config.json'),
    exportCachePath: path.join(server, 'export-cache'),
    diagramCachePath: path.join(server, 'diagram-cache'),
  });
  harnessMocks.events.length = 0;
  harnessMocks.invalidated.length = 0;
  return content;
}

/** Remove the current content folder. */
export function removeContent(): void {
  fs.rmSync(path.dirname(content), { recursive: true, force: true });
}

/**
 * Write files (and their folders) under the content folder.
 *
 * @param files - Relative path → text.
 */
export function writeFiles(files: Record<string, string>): void {
  for (const [rel, text] of Object.entries(files)) {
    const fsPath = path.join(content, rel);
    fs.mkdirSync(path.dirname(fsPath), { recursive: true });
    fs.writeFileSync(fsPath, text);
  }
}

/**
 * The browse path of a path under the content folder (without the
 * leading slash, as a route's `*` takes it).
 *
 * @param rel - Relative path (`''` for the content folder).
 * @returns The browse path.
 */
export const browse = (rel = ''): string =>
  fsPathToUrl(
    path.join(content, rel),
    getRoots(harnessMocks.config.roots),
  ).slice(1);

/**
 * True when a path under the content folder exists (links not followed).
 *
 * @param rel - Relative path.
 * @returns Whether it does.
 */
export const exists = (rel: string): boolean => {
  try {
    fs.lstatSync(path.join(content, rel));
    return true;
  } catch {
    return false;
  }
};

/**
 * Make a link to a folder: a junction on Windows (no privilege needed), a
 * symbolic link elsewhere.
 *
 * @param target - Absolute path of the folder.
 * @param rel - The link's path, relative to the content folder.
 */
export function linkFolder(target: string, rel: string): void {
  linkFolderAt(target, path.join(content, rel));
}

/** The caller of an app. */
export interface Caller {
  accessMode?: AccessMode;
  scopes?: ResolvedScopes | null;
}

/** The identity every test caller acts as, with its scopes. */
const identityWith = (scopes: Identity['scopes']): Identity => ({
  kind: 'session',
  name: 'ins@x.test',
  email: 'ins@x.test',
  seed: 'seed',
  scopes,
});

/**
 * An app with the operation routes, called as `caller`.
 *
 * @param caller - Access mode (default insider) and scopes (default none).
 * @returns The ready app.
 */
export async function operationsApp(
  caller: Caller = {},
): Promise<FastifyInstance> {
  const app = testApp();
  app.addHook('preHandler', (request, _reply, done) => {
    request.accessMode = caller.accessMode ?? 'insider';
    request.scopes = scopesAt(caller.scopes, 'read');
    request.access = {
      entry: 'pathDelete',
      class: 'content+insider',
      identity: identityWith(caller.scopes ?? null),
    };
    done();
  });
  await app.register(
    catalogRoutes({
      ...fileCreateHandlers,
      ...pathOperationHandlers,
      ...pathMoveRenameHandlers,
    }),
  );
  await app.ready();
  return app;
}

/**
 * PUT raw bytes to `fileUpload`.
 *
 * @param app - The app.
 * @param rel - The new path, relative to the content folder.
 * @param bytes - The body.
 * @returns Status and parsed body.
 */
export async function upload(app: FastifyInstance, rel: string, bytes: Buffer) {
  const res = await app.inject({
    method: 'PUT',
    url: `/api/upload/${browse(rel)}`,
    headers: { 'content-type': 'application/octet-stream' },
    payload: bytes,
  });
  return {
    status: res.statusCode,
    body: res.json<Record<string, unknown>>(),
  };
}

/**
 * POST a JSON body to an operation route.
 *
 * @param app - The app.
 * @param route - `create-file`, `delete`, `copy`, ….
 * @param rel - The source (or new) path, relative to the content folder.
 * @param payload - The body.
 * @returns Status and parsed body.
 */
export async function post(
  app: FastifyInstance,
  route: string,
  rel: string,
  payload: object = {},
) {
  const res = await app.inject({
    method: 'POST',
    url: `/api/${route}/${browse(rel)}`,
    payload,
  });
  return {
    status: res.statusCode,
    body: res.json<Record<string, unknown>>(),
  };
}
