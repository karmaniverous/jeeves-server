/**
 * `KNOWN_CLIENTS` (spec 3.19 §8.1; Decisions 158, 164): every entry is a
 * valid `clients.allow` entry and an exact URL, with its evidence and date.
 */

import { describe, expect, it } from 'vitest';

import { KNOWN_CLIENTS, knownClientSchema } from './knownClients.js';

describe('KNOWN_CLIENTS', () => {
  it.each(KNOWN_CLIENTS.map((c) => [c.name, c] as const))(
    '%s is an exact URL that passes the clients.allow entry rule',
    (_name, client) => {
      expect(knownClientSchema.parse(client)).toEqual(client);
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

  it.each([
    ['not a URL', 'claude'],
    ['a prefix (Decision 164)', 'https://chatgpt.com/oauth/'],
    ['a prefix written with a dot segment', 'https://chatgpt.com/oauth/.'],
    ['a prefix written with an encoded dot', 'https://chatgpt.com/oauth/%2e'],
    [
      'a prefix written with a parent segment',
      'https://chatgpt.com/oauth/x/..',
    ],
    ['a bare origin', 'https://claude.ai'],
    ['an http URL', 'http://claude.ai/oauth/client.json'],
  ])('refuses a clientId that is %s', (_name, clientId) => {
    expect(
      knownClientSchema.safeParse({ ...KNOWN_CLIENTS[0], clientId }).success,
    ).toBe(false);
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
