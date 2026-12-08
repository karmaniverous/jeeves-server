/**
 * `KNOWN_CLIENTS` (spec 3.19 §8.1; Decisions 158, 164): every entry is a
 * valid `clients.allow` entry and an exact URL, with its evidence and date.
 */

import { describe, expect, it } from 'vitest';

import { clientAllowEntrySchema } from './configAuthorizationServer.js';
import { KNOWN_CLIENTS, knownClientSchema } from './knownClients.js';

describe('KNOWN_CLIENTS', () => {
  it.each(KNOWN_CLIENTS.map((c) => [c.name, c] as const))(
    '%s passes the clients.allow entry rule as an exact URL',
    (_name, client) => {
      expect(knownClientSchema.parse(client)).toEqual(client);
      expect(clientAllowEntrySchema.safeParse(client.clientId).success).toBe(
        true,
      );
      // Decision 164: no prefix; an entry ending in `/` would be one.
      expect(new URL(client.clientId).pathname.endsWith('/')).toBe(false);
    },
  );

  it('lists each client_id once', () => {
    const ids = KNOWN_CLIENTS.map((c) => c.clientId);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('holds the clients proven live and ChatGPT and Codex by their plain documents', () => {
    expect(KNOWN_CLIENTS.map((c) => c.clientId)).toEqual(
      expect.arrayContaining([
        'https://claude.ai/oauth/mcp-oauth-client-metadata',
        'https://claude.ai/oauth/claude-code-client-metadata',
        'https://chatgpt.com/oauth/client.json',
        'https://chatgpt.com/oauth/codex/client.json',
      ]),
    );
  });

  it('refuses an entry with no evidence URL or a malformed date', () => {
    const entry = KNOWN_CLIENTS[0];
    expect(
      knownClientSchema.safeParse({ ...entry, evidence: 'oauth.net' }).success,
    ).toBe(false);
    expect(
      knownClientSchema.safeParse({ ...entry, checked: '8 Dec 2026' }).success,
    ).toBe(false);
  });
});
