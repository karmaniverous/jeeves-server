/**
 * The resource registry (Decision 127): `/mcp` on the public origin with the three levels, and which resource an RFC 8707 `resource` names: omitted means `/mcp` while it is the only one; an unknown or malformed one names none.
 */

import { describe, expect, it } from 'vitest';

import { makeRuntimeConfig } from '../../testing/authFixture.js';
import { resourceNamed, resourcesOf } from './resources.js';

const config = makeRuntimeConfig({
  overrides: { publicUrl: 'https://docs.example.com/' },
});

describe('resourcesOf', () => {
  it('has /mcp on the public origin, offering every level', () => {
    expect(resourcesOf(config)).toEqual([
      {
        id: 'mcp',
        url: 'https://docs.example.com/mcp',
        permissions: ['read', 'write', 'destructive'],
      },
    ]);
  });

  it('has none without a public origin, whatever the proxy headers', () => {
    const headless = makeRuntimeConfig({
      overrides: { trustProxyHeaders: true },
    });
    expect(resourcesOf(headless)).toEqual([]);
    expect(resourceNamed(headless, undefined)).toBeUndefined();
  });
});

describe('resourceNamed', () => {
  it.each([
    ['omitted, while /mcp is the only resource', undefined],
    ['its URL', 'https://docs.example.com/mcp'],
    [
      'its URL with an explicit default port',
      'https://docs.example.com:443/mcp',
    ],
    ['its URL with the host in capitals', 'https://DOCS.example.com/mcp'],
  ])('finds /mcp %s', (_name, requested) => {
    expect(resourceNamed(config, requested)?.id).toBe('mcp');
  });

  it.each([
    ['another path', 'https://docs.example.com/mcp/x'],
    ['a trailing slash', 'https://docs.example.com/mcp/'],
    ['another host', 'https://evil.example/mcp'],
    ['http', 'http://docs.example.com/mcp'],
    ['a relative URL', '/mcp'],
    ['an empty one', ''],
  ])('names nothing for %s', (_name, requested) => {
    expect(resourceNamed(config, requested)).toBeUndefined();
  });
});
