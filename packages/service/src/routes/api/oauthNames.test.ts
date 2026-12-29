import path from 'node:path';

import { type FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { makeRuntimeConfig } from '../../testing/authFixture.js';
import { catalogRoutes } from '../../testing/catalogRoutes.js';
import { serverError, testApp } from '../../testing/testApp.js';

const CRED_DIR = path.resolve('/srv/jeeves/credentials');

vi.mock('../../config/index.js', () => ({
  getConfig: () =>
    makeRuntimeConfig({
      overrides: {
        publicUrl: 'https://docs.example.com',
        oauth: { credentialDir: CRED_DIR, providers: {} },
      },
    }),
}));

const { oauthApiHandlers } = await import('./oauth.js');
const { credentialPath, INVALID_CREDENTIAL_NAME_ERROR } =
  await import('../../services/oauthState.js');

let app: FastifyInstance;

beforeAll(async () => {
  app = testApp();
  app.addHook('preHandler', (request, _reply, done) => {
    request.accessMode = 'insider';
    done();
  });
  await app.register(catalogRoutes(oauthApiHandlers));
  await app.ready();
});

afterAll(async () => {
  await app.close();
});

const BAD_NAMES = [
  '..',
  '.',
  '../etc',
  '../jason@johngalt.id',
  'a/b',
  'a\\b',
  'x@y.io/..',
  '/abs',
  'C:\\abs',
  'with space',
  '\u0000',
  'a\u0000b',
  'a\nb',
  'a\tb',
  'a\u007fb',
];

const GOOD_NAMES = [
  'google',
  'x',
  'salesforce-prod',
  'my.account_1',
  'jason@johngalt.id',
  'a+b@x.io',
  // `..` inside a name is not a path segment once separators are excluded.
  'a..b',
  // A leading `..` is part of the file name, not a parent segment.
  '..github',
  '...',
];

describe('credentialPath', () => {
  it.each(GOOD_NAMES)(
    'keeps %s inside the credential directory',
    {
      meta: {
        harm: 'access',
        catches:
          'An account\'s name with ".." in it writes a credential outside its folder.',
      },
    },
    (name) => {
      for (const file of [
        credentialPath(CRED_DIR, name, 'me'),
        credentialPath(CRED_DIR, 'google', name),
      ]) {
        expect(path.dirname(file)).toBe(CRED_DIR);
        const rel = path.relative(CRED_DIR, file);
        expect(rel).toBe(path.basename(file));
        expect(path.isAbsolute(rel)).toBe(false);
      }
      expect(credentialPath(CRED_DIR, 'google', name)).toBe(
        path.join(CRED_DIR, `google-${name}-oauth2.json`),
      );
    },
  );
});

describe('OAuth API routes reject invalid names with 400', () => {
  const q = (provider: string, account: string) =>
    `provider=${encodeURIComponent(provider)}&account=${encodeURIComponent(account)}`;

  /** The name-rule 400 (not some other 400). */
  const NAME_REJECTED = {
    statusCode: 400,
    body: serverError('SERVER_INVALID_REQUEST', INVALID_CREDENTIAL_NAME_ERROR),
  };
  const outcome = (res: { statusCode: number; json: () => unknown }) => ({
    statusCode: res.statusCode,
    body: res.json(),
  });

  it.each(BAD_NAMES)(
    'status: %j',
    {
      meta: {
        harm: 'access',
        catches:
          'A request with ".." in a name reads a file outside the credentials\' folder.',
      },
    },
    async (name) => {
      expect(
        outcome(await app.inject(`/api/oauth/status?${q(name, 'me')}`)),
      ).toEqual(NAME_REJECTED);
      expect(
        outcome(await app.inject(`/api/oauth/status?${q('google', name)}`)),
      ).toEqual(NAME_REJECTED);
    },
  );
});
