import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { clearAllPending } from '../../services/oauthState.js';
import { buildReply, buildRoutes } from './oauth.testHelpers.js';

let tmpDir: string;
let mockConfig: Record<string, unknown> | null = null;

vi.mock('../../config/index.js', () => ({
  getConfig: () => mockConfig,
}));

describe('OAuth API routes', () => {
  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jeeves-oauth-api-'));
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
    clearAllPending();
    fs.rmSync(tmpDir, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  // Helper to get route handlers
  function getHandlers() {
    return Promise.resolve(buildRoutes());
  }

  // ─── GET /oauth/token ───

  describe('GET /oauth/token', () => {
    it(
      'preserves old refresh_token when refresh response lacks one',
      {
        meta: {
          harm: 'data-loss',
          catches:
            'A refresh whose answer names no new refresh token deletes the stored one, so the account has to be connected again.',
        },
      },
      async () => {
        const credPath = path.join(tmpDir, 'github-me-oauth2.json');
        fs.writeFileSync(
          credPath,
          JSON.stringify({
            access_token: 'old-token',
            refresh_token: 'original-refresh',
            token_type: 'Bearer',
            obtained_at: new Date(Date.now() - 7200 * 1000).toISOString(),
            expires_in: 3600,
            tokenUrl: 'https://token.example.com/token',
            clientId: 'cid',
            clientSecret: 'csecret',
          }),
        );

        vi.stubGlobal(
          'fetch',
          vi.fn().mockResolvedValue({
            ok: true,
            json: () =>
              Promise.resolve({
                access_token: 'new-access-token',
                token_type: 'Bearer',
                expires_in: 7200,
                // no refresh_token in response
              }),
          }),
        );

        const routes = await getHandlers();
        const { reply, capture } = buildReply();
        await routes['/api/oauth/token'].handler(
          {
            query: { provider: 'github', account: 'me' },
            accessMode: 'insider',
          },
          reply,
        );
        expect(capture.statusCode).toBe(200);

        const updated = JSON.parse(fs.readFileSync(credPath, 'utf8')) as Record<
          string,
          unknown
        >;
        expect(updated.access_token).toBe('new-access-token');
        expect(updated.refresh_token).toBe('original-refresh');

        vi.unstubAllGlobals();
      },
    );
  });
});
