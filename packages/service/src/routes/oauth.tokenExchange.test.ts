/**
 * Tests for OAuth2 callback route (GET /oauth/callback).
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

  it('exchanges code and writes credential file on success', async () => {
    storePending('valid-state', {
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
          Promise.resolve({
            access_token: 'new-access',
            token_type: 'Bearer',
            refresh_token: 'new-refresh',
            expires_in: 3600,
            scope: 'repo',
          }),
      }),
    );

    const handler = await getHandler();
    const { reply, capture } = buildReply();
    const result = await handler(
      { query: { code: 'auth-code', state: 'valid-state' } },
      reply,
    );
    expect(capture.statusCode).toBe(200);
    expect(result).toContain('Authorization complete');

    // Verify credential file was written
    const credPath = path.join(tmpDir, 'github-myuser-oauth2.json');
    expect(fs.existsSync(credPath)).toBe(true);

    const cred = JSON.parse(fs.readFileSync(credPath, 'utf8')) as Record<
      string,
      unknown
    >;
    expect(cred.access_token).toBe('new-access');
    expect(cred.refresh_token).toBe('new-refresh');
    expect(cred.provider).toBe('github');
    expect(cred.account).toBe('myuser');
    expect(cred.tokenUrl).toBe('https://provider.example.com/token');
    expect(cred.clientId).toBe('cid');
    expect(cred.clientSecret).toBe('csecret');
    expect(cred.obtained_at).toBeTruthy();

    vi.unstubAllGlobals();
  });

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

  it('renders error when token exchange fails (non-ok response)', async () => {
    storePending('fail-state', {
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
        ok: false,
        text: () => Promise.resolve('invalid_grant'),
      }),
    );

    const handler = await getHandler();
    const { reply, capture } = buildReply();
    const result = await handler(
      { query: { code: 'bad-code', state: 'fail-state' } },
      reply,
    );
    expect(capture.statusCode).toBe(502);
    expect(result).toContain('invalid_grant');

    vi.unstubAllGlobals();
  });

  it('renders error when token exchange throws', async () => {
    storePending('throw-state', {
      tokenUrl: 'https://provider.example.com/token',
      clientId: 'cid',
      clientSecret: 'csecret',
      redirectUri: 'https://jeeves.example.com/oauth/callback',
      provider: 'github',
      account: 'myuser',
    });

    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new Error('Network error')),
    );

    const handler = await getHandler();
    const { reply, capture } = buildReply();
    const result = await handler(
      { query: { code: 'code', state: 'throw-state' } },
      reply,
    );
    expect(capture.statusCode).toBe(502);
    expect(result).toContain('Network error');

    vi.unstubAllGlobals();
  });

  it('state is single-use (consumed after first callback)', async () => {
    storePending('once-state', {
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
          Promise.resolve({ access_token: 'tok', token_type: 'Bearer' }),
      }),
    );

    const handler = await getHandler();

    // First call succeeds
    const { reply: r1, capture: c1 } = buildReply();
    await handler({ query: { code: 'code', state: 'once-state' } }, r1);
    expect(c1.statusCode).toBe(200);

    // Second call with same state fails
    const { reply: r2, capture: c2 } = buildReply();
    const result2 = await handler(
      { query: { code: 'code', state: 'once-state' } },
      r2,
    );
    expect(c2.statusCode).toBe(400);
    expect(result2).toContain('expired or invalid');

    vi.unstubAllGlobals();
  });

  it('creates credential directory if it does not exist', async () => {
    const nestedDir = path.join(tmpDir, 'nested', 'creds');
    (mockConfig as Record<string, unknown>).oauth = {
      credentialDir: nestedDir,
      providers: {},
    };

    storePending('dir-state', {
      tokenUrl: 'https://provider.example.com/token',
      clientId: 'cid',
      clientSecret: 'csecret',
      redirectUri: 'https://jeeves.example.com/oauth/callback',
      provider: 'test',
      account: 'user',
    });

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({ access_token: 'tok', token_type: 'Bearer' }),
      }),
    );

    const handler = await getHandler();
    const { reply, capture } = buildReply();
    await handler({ query: { code: 'code', state: 'dir-state' } }, reply);
    expect(capture.statusCode).toBe(200);
    expect(fs.existsSync(path.join(nestedDir, 'test-user-oauth2.json'))).toBe(
      true,
    );

    vi.unstubAllGlobals();
  });

  it('includes PKCE code_verifier in token exchange', async () => {
    storePending('pkce-state', {
      tokenUrl: 'https://provider.example.com/token',
      clientId: 'cid',
      clientSecret: 'csecret',
      redirectUri: 'https://jeeves.example.com/oauth/callback',
      provider: 'github',
      account: 'myuser',
      codeVerifier: 'my-code-verifier',
    });

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({ access_token: 'tok', token_type: 'Bearer' }),
    });
    vi.stubGlobal('fetch', mockFetch);

    const handler = await getHandler();
    const { reply } = buildReply();
    await handler({ query: { code: 'code', state: 'pkce-state' } }, reply);

    // Verify code_verifier was included in the POST body
    const callArgs = mockFetch.mock.calls[0] as [string, { body: string }];
    expect(callArgs[1].body).toContain('code_verifier=my-code-verifier');

    vi.unstubAllGlobals();
  });
});
