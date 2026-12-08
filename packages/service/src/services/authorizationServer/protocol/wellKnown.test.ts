import { getOAuthProtectedResourceMetadataUrl } from '@modelcontextprotocol/server';
import { describe, expect, it } from 'vitest';

import { wellKnownUrl } from './wellKnown.js';

describe('wellKnownUrl', () => {
  it('gives the issuer its authorization-server metadata URL', () => {
    expect(
      wellKnownUrl('https://files.example.com', 'oauth-authorization-server'),
    ).toBe('https://files.example.com/.well-known/oauth-authorization-server');
  });

  it('inserts the well-known path before a resource path', () => {
    expect(
      wellKnownUrl('https://files.example.com/mcp', 'oauth-protected-resource'),
    ).toBe(
      'https://files.example.com/.well-known/oauth-protected-resource/mcp',
    );
  });

  it.each([
    'https://files.example.com/mcp',
    'https://files.example.com:8443/mcp',
    'https://files.example.com/mcp/',
    'https://files.example.com/a/b',
    'https://files.example.com/',
    'https://files.example.com/mcp?x=1',
    'https://files.example.com/mcp#frag',
  ])("equals the MCP SDK's URL for %s", (resource) => {
    expect(wellKnownUrl(resource, 'oauth-protected-resource')).toBe(
      getOAuthProtectedResourceMetadataUrl(new URL(resource)),
    );
  });
});
