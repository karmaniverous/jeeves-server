/**
 * The OAuth callback writes the credential under its file lock (Dev Plan
 * T13), the lock a token refresh holds while it reads, refreshes and
 * writes the same file.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { clearAllPending, storePending } from '../services/oauthState.js';
import { withFileLock } from '../util/lockManager.js';
import { buildFastify, buildReply } from './oauth.testHelpers.js';

let tmpDir: string;
let mockConfig: Record<string, unknown> | null = null;

vi.mock('../config/index.js', () => ({
  getConfig: () => mockConfig,
}));

const { oauthRoute } = await import('./oauth.js');

describe('GET /oauth/callback under the credential lock', () => {
  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jeeves-oauth-lock-'));
    mockConfig = {
      branding: { name: 'Acme Docs' },
      oauth: { credentialDir: tmpDir, providers: {} },
    };
  });

  afterEach(() => {
    clearAllPending();
    fs.rmSync(tmpDir, { recursive: true, force: true });
    vi.unstubAllGlobals();
  });

  it('waits for the credential file lock before writing', async () => {
    storePending('lock-state', {
      tokenUrl: 'https://provider.example.com/token',
      clientId: 'cid',
      clientSecret: 'csecret',
      redirectUri: 'https://jeeves.example.com/oauth/callback',
      provider: 'github',
      account: 'myuser',
    });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({ access_token: 'new-access', expires_in: 3600 }),
      }),
    );
    const credPath = path.join(tmpDir, 'github-myuser-oauth2.json');

    let release: () => void = () => undefined;
    const held = withFileLock(
      credPath,
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );

    const { routes, instance } = buildFastify();
    await oauthRoute(instance as never, {});
    const { reply, capture } = buildReply();
    const pending = routes['/oauth/callback'].handler(
      { query: { code: 'auth-code', state: 'lock-state' } },
      reply,
    );
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(fs.existsSync(credPath)).toBe(false);

    release();
    await held;
    await pending;
    expect(capture.statusCode).toBe(200);
    const cred = JSON.parse(fs.readFileSync(credPath, 'utf8')) as {
      access_token: string;
    };
    expect(cred.access_token).toBe('new-access');
  });
});
