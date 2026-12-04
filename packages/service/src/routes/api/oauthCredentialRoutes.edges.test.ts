/**
 * The credential routes on a credential file they can't use as read: the
 * status of an unreadable file is "expired" (it needs re-authorizing), and
 * a refresh that finds, once it holds the file's lock, that the refresh
 * token is gone answers `SERVER_OAUTH_REFRESH_FAILED` without calling the
 * provider.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { credentialPath } from '../../services/oauthState.js';
import { serverError } from '../../testing/testApp.js';
import { withFileLock } from '../../util/lockManager.js';
import { buildReply, buildRoutes } from './oauth.testHelpers.js';

let tmpDir = '';
let mockConfig: Record<string, unknown> | null = null;

vi.mock('../../config/index.js', () => ({
  getConfig: () => mockConfig,
}));

const query = { provider: 'github', account: 'me' };

/** The expired credential, with or without its refresh token. */
const expired = (refreshToken?: string) =>
  JSON.stringify({
    access_token: 'old-token',
    ...(refreshToken ? { refresh_token: refreshToken } : {}),
    token_type: 'Bearer',
    obtained_at: '2026-01-01T00:00:00.000Z',
    expires_in: 3600,
    tokenUrl: 'https://token.example.com/token',
    clientId: 'cid',
    clientSecret: 'csecret',
  });

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jeeves-oauth-edges-'));
  mockConfig = {
    oauth: {
      credentialDir: tmpDir,
      providers: {
        github: {
          authUrl: 'https://github.com/login/oauth/authorize',
          tokenUrl: 'https://github.com/login/oauth/access_token',
          pkce: false,
          defaultScopes: ['repo'],
        },
      },
    },
  };
});

afterEach(() => {
  vi.unstubAllGlobals();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('GET /api/oauth/status', () => {
  it('reports an unreadable credential file as existing and expired', async () => {
    fs.writeFileSync(credentialPath(tmpDir, 'github', 'me'), '{ not json');
    const routes = await buildRoutes();
    const { reply, capture } = buildReply();
    await routes['/api/oauth/status'].handler(
      { query, accessMode: 'insider' },
      reply,
    );
    expect(capture.statusCode).toBe(200);
    expect(capture.body).toEqual({
      exists: true,
      expired: true,
      provider: 'github',
      account: 'me',
    });
  });
});

describe('GET /api/oauth/token', () => {
  it('fails without calling the provider when the refresh token is gone under the lock', async () => {
    const file = credentialPath(tmpDir, 'github', 'me');
    fs.writeFileSync(file, expired('my-refresh'));
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const routes = await buildRoutes();
    const { reply, capture } = buildReply();
    // Another writer holds the lock while the token call reads the file,
    // then drops the refresh token (keeping obtained_at) before releasing.
    let call: Promise<unknown> = Promise.resolve();
    await withFileLock(file, async () => {
      call = routes['/api/oauth/token'].handler(
        { query, accessMode: 'insider' },
        reply,
      );
      await new Promise((resolve) => setTimeout(resolve, 100));
      fs.writeFileSync(file, expired());
    });
    await call;

    expect(capture.statusCode).toBe(401);
    expect(capture.body).toEqual(
      serverError('SERVER_OAUTH_REFRESH_FAILED', 'Re-authorization required'),
    );
    expect(fetchMock).not.toHaveBeenCalled();
    expect(fs.readFileSync(file, 'utf8')).toBe(expired());
  });
});
