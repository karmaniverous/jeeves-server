import { describe, expect, it } from 'vitest';

import { matchRedirectUri } from './redirectUri.js';

const claude = 'https://claude.ai/api/mcp/auth_callback';
const v4 = 'http://127.0.0.1/callback';
const v6 = 'http://[::1]/callback';
/** Claude Code's CIMD lists `http://localhost/callback` and `v4`. */
const local = 'http://localhost/callback';

describe('matchRedirectUri', () => {
  it.each([
    ['an exact match', claude, [claude]],
    ['one of several', claude, ['https://a.example/cb', claude]],
    [
      'a loopback IPv4 URI on another port',
      'http://127.0.0.1:53817/callback',
      [v4],
    ],
    [
      'a loopback IPv6 URI on another port',
      'http://[::1]:53817/callback',
      [v6],
    ],
    [
      'a loopback URI registered with a port',
      'http://127.0.0.1:9/callback',
      ['http://127.0.0.1:8080/callback'],
    ],
    [
      'localhost on another port (Claude Code)',
      'http://localhost:3118/callback',
      [local],
    ],
    ['localhost without a port', 'http://localhost/callback', [local]],
    [
      'a loopback URI with its query',
      'http://127.0.0.1:5/cb?x=1',
      ['http://127.0.0.1/cb?x=1'],
    ],
  ])('accepts %s', (_name, requested, registered) => {
    expect(matchRedirectUri(requested, registered)).toBe(true);
  });

  it.each([
    ['nothing registered', claude, []],
    ['a longer path', `${claude}/x`, [claude]],
    ['a prefix', 'https://claude.ai/api/mcp', [claude]],
    ['another case', claude.toUpperCase(), [claude]],
    ['an added query', `${claude}?a=1`, [claude]],
    ['an added fragment', `${claude}#a`, [claude]],
    ['a trailing slash', `${claude}/`, [claude]],
    [
      'an https URI on another port',
      'https://claude.ai:444/api/mcp/auth_callback',
      [claude],
    ],
    ['a loopback URI with another path', 'http://127.0.0.1:5/other', [v4]],
    [
      'a loopback URI with dot segments',
      'http://127.0.0.1:5/x/../callback',
      [v4],
    ],
    ['a loopback URI with user info', 'http://u@127.0.0.1:5/callback', [v4]],
    [
      'a loopback URI with another query',
      'http://127.0.0.1:5/callback?x=1',
      [v4],
    ],
    ['a loopback URI with a fragment', 'http://127.0.0.1:5/callback#x', [v4]],
    ['another loopback address', 'http://127.0.0.2:5/callback', [v4]],
    ['IPv6 for an IPv4 registration', 'http://[::1]:5/callback', [v4]],
    [
      'localhost for a 127.0.0.1 registration',
      'http://localhost:5/callback',
      [v4],
    ],
    [
      '127.0.0.1 for a localhost registration',
      'http://127.0.0.1:5/callback',
      [local],
    ],
    ['an upper-case LOCALHOST', 'http://LOCALHOST:5/callback', [local]],
    ['a localhost subdomain', 'http://a.localhost:5/callback', [local]],
    ['localhost with another path', 'http://localhost:5/other', [local]],
    [
      'https on loopback',
      'https://127.0.0.1:5/callback',
      ['https://127.0.0.1/callback'],
    ],
    [
      'an http non-loopback host',
      'http://example.com:5/callback',
      ['http://example.com/callback'],
    ],
    ['not a URL', 'nope', [v4]],
    ['a registration that is not a URL', 'http://127.0.0.1:5/callback', ['::']],
  ])('refuses %s', (_name, requested, registered) => {
    expect(matchRedirectUri(requested, registered)).toBe(false);
  });
});
