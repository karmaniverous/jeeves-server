import { describe, expect, it } from 'vitest';

import { parsePlainHttpsUrl } from './httpsUrl.js';

describe('parsePlainHttpsUrl', () => {
  it.each([
    'https://claude.ai',
    'https://claude.ai/oauth/',
    'https://claude.ai:8443/oauth/claude-client.json',
    'https://[::1]/x',
  ])('parses %s', (value) => {
    expect(parsePlainHttpsUrl(value)?.href).toBe(new URL(value).href);
  });

  it.each([
    ['not a URL', 'claude.ai/oauth/'],
    ['empty', ''],
    ['http', 'http://claude.ai/oauth/'],
    ['another scheme', 'ftp://claude.ai/oauth/'],
    ['a query', 'https://claude.ai/x?a=1'],
    ['an empty query', 'https://claude.ai/x?'],
    ['a fragment', 'https://claude.ai/x#a'],
    ['an empty fragment', 'https://claude.ai/x#'],
    ['a user name', 'https://u@claude.ai/x'],
    ['a password', 'https://:p@claude.ai/x'],
  ])('refuses %s', (_name, value) => {
    expect(parsePlainHttpsUrl(value)).toBeUndefined();
  });
});
