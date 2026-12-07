import { describe, expect, it } from 'vitest';

import { matchesAllowList } from './allowList.js';

const exact = 'https://claude.ai/oauth/claude-client.json';
const prefix = 'https://claude.ai/oauth/';

describe('matchesAllowList (spec §7)', () => {
  it.each([
    ['the identical URL', exact, [exact]],
    ['a URL under a prefix', exact, [prefix]],
    [
      'a deeper URL under a prefix',
      'https://claude.ai/oauth/a/b.json',
      [prefix],
    ],
    [
      'the same host in another case',
      'https://CLAUDE.ai/oauth/claude-client.json',
      [exact],
    ],
    [
      'an explicit default port',
      'https://claude.ai:443/oauth/claude-client.json',
      [exact],
    ],
    ['an entry among others', exact, ['https://x.example/', exact]],
  ])('admits %s', (_name, clientId, allow) => {
    expect(matchesAllowList(clientId, allow)).toBe(true);
  });

  it.each([
    ['an empty list', exact, []],
    [
      'a look-alike host',
      'https://claude.ai.evil.example/oauth/claude-client.json',
      [prefix],
    ],
    [
      'a look-alike host against a bare origin',
      'https://claude.ai.evil.example/x',
      ['https://claude.ai'],
    ],
    ['a sibling path', 'https://claude.ai/oauthx/claude-client.json', [prefix]],
    [
      'a path that only starts like the entry',
      'https://claude.ai/oauth/claude-client.json.evil',
      [exact],
    ],
    ['a parent of an exact entry', 'https://claude.ai/oauth/', [exact]],
    [
      'dot segments out of the prefix',
      'https://claude.ai/oauth/../admin.json',
      [prefix],
    ],
    [
      'encoded dot segments out of the prefix',
      'https://claude.ai/oauth/%2e%2e/admin.json',
      [prefix],
    ],
    [
      'another port',
      'https://claude.ai:8443/oauth/claude-client.json',
      [prefix],
    ],
    ['http', 'http://claude.ai/oauth/claude-client.json', [prefix]],
    ['a query', `${exact}?x=1`, [prefix]],
    ['an empty query', `${exact}?`, [prefix]],
    ['a fragment', `${exact}#x`, [prefix]],
    ['an empty fragment', `${exact}#`, [prefix]],
    [
      'user info',
      'https://claude.ai@evil.example/oauth/x.json',
      ['https://evil.example/'],
    ],
    [
      'user info on the right host',
      'https://u:p@claude.ai/oauth/x.json',
      [prefix],
    ],
    ['a subdomain', 'https://x.claude.ai/oauth/claude-client.json', [prefix]],
    [
      'an http entry',
      'https://claude.ai/oauth/x.json',
      ['http://claude.ai/oauth/'],
    ],
    ['an entry with a query', exact, [`${exact}?x=1`]],
    ['an entry that is not a URL', exact, ['claude.ai/oauth/']],
    ['a client_id that is not a URL', 'claude.ai/oauth/x.json', [prefix]],
  ])('refuses %s', (_name, clientId, allow) => {
    expect(matchesAllowList(clientId, allow)).toBe(false);
  });
});
