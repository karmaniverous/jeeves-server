// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

import { CHATGPT_CLIENT_DOCUMENT } from '../../testing/chatgptClientDocument.js';
import {
  allowedClientEntries,
  clientSourceOf,
  isClientAllowed,
  resolveClient,
} from './clients.js';
import { createClientMetadataCache, type FetchLike } from './protocol/index.js';
import type { AuthorizationServerSettings } from './settings.js';

const CLAUDE = 'https://claude.ai/oauth/claude-client.json';
const STATIC = 'local-tool';

const settings = (
  allow: string[] = [],
  known = true,
): AuthorizationServerSettings => ({
  enabled: true,
  grantDir: '/tmp/grants',
  accessTokenTtlSeconds: 3600,
  grantIdleDays: 30,
  clients: {
    known,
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
  known = true,
) =>
  resolveClient(settings(allow, known), clientId, {
    fetch,
    cache: createClientMetadataCache(),
  });

/** A client KNOWN_CLIENTS lists. */
const KNOWN = 'https://zed.dev/oauth/client-metadata.json';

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

  it('admits a known client with clients.allow empty, and not with clients.known false', () => {
    expect(isClientAllowed(settings(), KNOWN)).toBe(true);
    expect(isClientAllowed(settings([], false), KNOWN)).toBe(false);
    // Config still adds to the set when the known clients are dropped.
    expect(isClientAllowed(settings([KNOWN], false), KNOWN)).toBe(true);
  });
});

describe('clientSourceOf', () => {
  it('names the first of static, config and known that admits a client', () => {
    expect(clientSourceOf(settings([STATIC]), STATIC)).toBe('static');
    expect(clientSourceOf(settings([KNOWN]), KNOWN)).toBe('config');
    expect(clientSourceOf(settings(), KNOWN)).toBe('known');
    expect(clientSourceOf(settings([], false), KNOWN)).toBeUndefined();
    expect(clientSourceOf(settings(), CLAUDE)).toBeUndefined();
  });
});

describe('allowedClientEntries', () => {
  it('is clients.allow plus KNOWN_CLIENTS, or clients.allow alone', () => {
    expect(allowedClientEntries(settings([CLAUDE]))).toEqual(
      expect.arrayContaining([CLAUDE, KNOWN]),
    );
    expect(allowedClientEntries(settings([CLAUDE], false))).toEqual([CLAUDE]);
  });
});

describe('resolveClient', () => {
  it('answers a static client without fetching', async () => {
    const fetch = answering({});
    expect(await resolve(fetch, STATIC)).toEqual({
      ok: true,
      client: {
        clientId: STATIC,
        source: 'static',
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
        source: 'config',
        name: 'Claude',
        host: 'claude.ai',
        redirectUris: ['https://claude.ai/api/mcp/auth_callback'],
      },
    });
    expect(fetch).toHaveBeenCalledOnce();
  });

  it('fetches a known client with clients.allow empty: the fetch checks the same set', async () => {
    const fetch = answering({
      client_id: KNOWN,
      client_name: 'Zed',
      redirect_uris: ['http://127.0.0.1/callback'],
    });
    const result = await resolve(fetch, KNOWN, []);
    expect(result).toMatchObject({
      ok: true,
      client: { source: 'known', host: 'zed.dev', name: 'Zed' },
    });
    expect(fetch).toHaveBeenCalledOnce();
  });

  it('refuses a known client with clients.known false, fetching nothing', async () => {
    const fetch = answering({});
    expect(await resolve(fetch, KNOWN, [], false)).toEqual({
      ok: false,
      reason: 'notAllowed',
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('admits ChatGPT by its document as fetched, as a known client (Decisions 161, 164)', async () => {
    const fetch = answering(CHATGPT_CLIENT_DOCUMENT);
    const result = await resolve(fetch, CHATGPT_CLIENT_DOCUMENT.client_id, []);
    expect(result).toEqual({
      ok: true,
      client: {
        clientId: CHATGPT_CLIENT_DOCUMENT.client_id,
        source: 'known',
        name: 'ChatGPT',
        host: 'chatgpt.com',
        redirectUris: CHATGPT_CLIENT_DOCUMENT.redirect_uris,
      },
    });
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
    [
      'a status other than 200',
      answering({}, 404),
      { reason: 'http_status', status: 404 },
    ],
    [
      'a document for another client_id',
      answering({
        client_id: 'https://claude.ai/oauth/other',
        redirect_uris: ['https://claude.ai/cb'],
      }),
      { reason: 'client_id_mismatch' },
    ],
    [
      'a document without redirect URIs',
      answering({ client_id: CLAUDE }),
      { reason: 'invalid_metadata' },
    ],
  ])(
    'refuses %s as metadata, naming the fetch reason and no message (Decision 165)',
    async (_name, fetch, failure) => {
      expect(await resolve(fetch)).toEqual({
        ok: false,
        reason: 'metadata',
        failure,
      });
    },
  );
});
