/**
 * The Connected apps card's wording: a level names every level it includes, and an app is vouched for by its `client_id`'s host, or by this server for a static client.
 */
import { describe, expect, it } from 'vitest';

import { clientHostOf, levelAllows } from './connectedApps';

describe('levelAllows', () => {
  it.each([
    ['read', 'see files'],
    ['write', 'see files; create and change files, including overwriting them'],
    [
      'destructive',
      'see files; create and change files, including overwriting them; delete and move files',
    ],
  ] as const)('names everything %s includes', (level, words) => {
    expect(levelAllows(level)).toBe(words);
  });
});

describe('clientHostOf', () => {
  it.each([
    ['https://claude.ai/oauth/mcp-oauth-client-metadata', 'claude.ai'],
    ['https://example.com:8443/c.json', 'example.com:8443'],
    ['my-static-client', null],
    ['http://example.com/c.json', null],
  ])('%s → %s', (clientId, host) => {
    expect(clientHostOf(clientId)).toBe(host);
  });
});
