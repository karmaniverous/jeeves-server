// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

import { isClientAllowed, resolveClient } from './clients.js';
import { createClientMetadataCache, type FetchLike } from './protocol/index.js';
import type { AuthorizationServerSettings } from './settings.js';

const CLAUDE = 'https://claude.ai/oauth/claude-client.json';
const STATIC = 'local-tool';

const settings = (allow: string[] = []): AuthorizationServerSettings => ({
  enabled: true,
  grantDir: '/tmp/grants',
  accessTokenTtlSeconds: 3600,
  grantIdleDays: 30,
  clients: {
    allow,
    static: [
      {
        clientId: STATIC,
        name: 'Local tool',
        redirectUris: ['http://127.0.0.1/cb'],
      },
    ],
  },
});

const answering = (body: unknown, status = 200) =>
  vi.fn<FetchLike>(() =>
    Promise.resolve(new Response(JSON.stringify(body), { status })),
  );

const resolve = (
  fetch: FetchLike,
  clientId = CLAUDE,
  allow = ['https://claude.ai/oauth/'],
) =>
  resolveClient(settings(allow), clientId, {
    fetch,
    cache: createClientMetadataCache(),
  });

describe('isClientAllowed', () => {
  it('admits a static client and an allowed CIMD client, nothing else', () => {
    const s = settings(['https://claude.ai/oauth/']);
    expect(isClientAllowed(s, STATIC)).toBe(true);
    expect(isClientAllowed(s, CLAUDE)).toBe(true);
    expect(isClientAllowed(s, 'https://claude.ai.evil.example/oauth/x')).toBe(
      false,
    );
    expect(isClientAllowed(settings(), CLAUDE)).toBe(false);
  });
});

describe('resolveClient', () => {
  it('answers a static client without fetching', async () => {
    const fetch = answering({});
    expect(await resolve(fetch, STATIC)).toEqual({
      ok: true,
      client: {
        clientId: STATIC,
        name: 'Local tool',
        redirectUris: ['http://127.0.0.1/cb'],
      },
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('refuses an unlisted client before fetching anything', async () => {
    const fetch = answering({});
    expect(await resolve(fetch, CLAUDE, [])).toEqual({
      ok: false,
      reason: 'notAllowed',
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('fetches an allowed client document: its name and redirect URIs', async () => {
    const fetch = answering({
      client_id: CLAUDE,
      client_name: 'Claude',
      redirect_uris: ['https://claude.ai/api/mcp/auth_callback'],
    });
    expect(await resolve(fetch)).toEqual({
      ok: true,
      client: {
        clientId: CLAUDE,
        name: 'Claude',
        redirectUris: ['https://claude.ai/api/mcp/auth_callback'],
      },
    });
    expect(fetch).toHaveBeenCalledOnce();
  });

  it('names a client without client_name by its host', async () => {
    const fetch = answering({
      client_id: CLAUDE,
      redirect_uris: ['https://claude.ai/cb'],
    });
    const result = await resolve(fetch);
    expect(result.ok && result.client.name).toBe('claude.ai');
  });

  it.each([
    ['a status other than 200', answering({}, 404)],
    [
      'a document for another client_id',
      answering({
        client_id: 'https://claude.ai/oauth/other',
        redirect_uris: ['https://claude.ai/cb'],
      }),
    ],
    ['a document without redirect URIs', answering({ client_id: CLAUDE })],
  ])('refuses %s as metadata', async (_name, fetch) => {
    expect(await resolve(fetch)).toEqual({ ok: false, reason: 'metadata' });
  });
});
