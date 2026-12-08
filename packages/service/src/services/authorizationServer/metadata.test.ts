import { describe, expect, it } from 'vitest';

import { grantConfig } from '../../testing/authorizationServerFixture.js';
import {
  authorizationServerMetadata,
  issuerOf,
  protectedResourceMetadata,
  resourceMetadataUrl,
} from './metadata.js';
import { resourcesOf } from './resources.js';

const config = grantConfig('/tmp/grants');
const issuer = 'https://docs.example.com';

describe('the discovery documents', () => {
  it('take the issuer from publicUrl, and none without one', () => {
    expect(issuerOf(config)).toBe(issuer);
    expect(issuerOf(grantConfig('/tmp/g', { publicUrl: undefined }))).toBe(
      undefined,
    );
  });

  it('are spec §6.1 for the authorization server, offline_access listed', () => {
    expect(authorizationServerMetadata(issuer)).toEqual({
      issuer,
      authorization_endpoint: `${issuer}/oauth2/authorize`,
      token_endpoint: `${issuer}/oauth2/token`,
      revocation_endpoint: `${issuer}/oauth2/revoke`,
      response_types_supported: ['code'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['none'],
      revocation_endpoint_auth_methods_supported: ['none'],
      scopes_supported: ['read', 'write', 'destructive', 'offline_access'],
      authorization_response_iss_parameter_supported: true,
      client_id_metadata_document_supported: true,
    });
  });

  it('are spec §6.2 for /mcp, named after the branding', () => {
    const [mcp] = resourcesOf(config);
    expect(resourceMetadataUrl(mcp)).toBe(
      `${issuer}/.well-known/oauth-protected-resource/mcp`,
    );
    expect(protectedResourceMetadata(config, issuer, mcp)).toEqual({
      resource: `${issuer}/mcp`,
      authorization_servers: [issuer],
      scopes_supported: ['read', 'write', 'destructive'],
      bearer_methods_supported: ['header'],
      resource_name: 'Jeeves Server',
    });
    const branded = { ...config, branding: { name: 'Acme', emoji: 'A' } };
    expect(protectedResourceMetadata(branded, issuer, mcp).resource_name).toBe(
      'Acme',
    );
  });
});
