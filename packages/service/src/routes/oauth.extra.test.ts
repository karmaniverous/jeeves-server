/**
 * The OAuth2 callback keeps the provider's other token fields as `extra`
 * (#275).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { clearAllPending, storePending } from '../services/oauthState.js';
import { buildFastify, buildReply } from './oauth.testHelpers.js';

let tmpDir: string;
let mockConfig: Record<string, unknown> | null = null;

vi.mock('../config/index.js', () => ({
  getConfig: () => mockConfig,
}));

const { oauthRoute } = await import('./oauth.js');

describe('GET /oauth/callback', () => {
  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jeeves-oauth-cb-'));
    mockConfig = {
      branding: { name: 'Acme Docs' },
      oauth: {
        credentialDir: tmpDir,
        providers: {},
      },
    };
  });

  afterEach(() => {
    clearAllPending();
    fs.rmSync(tmpDir, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  async function getHandler() {
    const { routes, instance } = buildFastify();
    await oauthRoute(instance as never, {});
    return routes['/oauth/callback'].handler;
  }

  it("keeps the provider's other token fields as extra (#275)", async () => {
    storePending('sf-state', {
      tokenUrl: 'https://login.salesforce.com/services/oauth2/token',
      clientId: 'cid',
      clientSecret: 'csecret',
      redirectUri: 'https://jeeves.example.com/oauth/callback',
      provider: 'salesforce',
      account: 'org',
    });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            access_token: 'sf-access',
            refresh_token: 'sf-refresh',
            token_type: 'Bearer',
            instance_url: 'https://acme.my.salesforce.com',
            id: 'https://login.salesforce.com/id/00D/005',
            issued_at: '1700000000000',
            signature: 'sig',
          }),
      }),
    );

    const handler = await getHandler();
    const { reply } = buildReply();
    await handler({ query: { code: 'c', state: 'sf-state' } }, reply);

    const cred = JSON.parse(
      fs.readFileSync(path.join(tmpDir, 'salesforce-org-oauth2.json'), 'utf8'),
    ) as Record<string, unknown>;
    expect(cred.extra).toEqual({
      instance_url: 'https://acme.my.salesforce.com',
      id: 'https://login.salesforce.com/id/00D/005',
      issued_at: '1700000000000',
      signature: 'sig',
    });
    expect(cred).not.toHaveProperty('expires_in');

    vi.unstubAllGlobals();
  });

  it('writes no extra when the provider sends only the usual fields', async () => {
    storePending('plain-state', {
      tokenUrl: 'https://provider.example.com/token',
      clientId: 'cid',
      clientSecret: 'csecret',
      redirectUri: 'https://jeeves.example.com/oauth/callback',
      provider: 'github',
      account: 'plain',
    });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({ access_token: 'a', token_type: 'Bearer' }),
      }),
    );
    const handler = await getHandler();
    const { reply } = buildReply();
    await handler({ query: { code: 'c', state: 'plain-state' } }, reply);
    const cred = JSON.parse(
      fs.readFileSync(path.join(tmpDir, 'github-plain-oauth2.json'), 'utf8'),
    ) as Record<string, unknown>;
    expect(cred).not.toHaveProperty('extra');
    vi.unstubAllGlobals();
  });
});
