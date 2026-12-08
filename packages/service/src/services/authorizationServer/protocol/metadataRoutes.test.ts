// @vitest-environment node
import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';

import { registerOAuthMetadataRoutes } from './metadataRoutes.js';
import type {
  AuthorizationServerMetadata,
  ProtectedResourceMetadata,
} from './schemas.js';

const issuer = 'https://files.example.com';
const authorizationServer: AuthorizationServerMetadata = {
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
};
const mcp: ProtectedResourceMetadata = {
  resource: `${issuer}/mcp`,
  authorization_servers: [issuer],
  scopes_supported: ['read', 'write', 'destructive'],
  bearer_methods_supported: ['header'],
  resource_name: 'Files',
};

describe('registerOAuthMetadataRoutes', () => {
  it('serves both documents on their well-known paths, cacheable for 300 s', async () => {
    const app = Fastify();
    const paths = registerOAuthMetadataRoutes(app, {
      authorizationServer,
      resources: [mcp],
    });
    expect(paths).toEqual([
      '/.well-known/oauth-authorization-server',
      '/.well-known/oauth-protected-resource/mcp',
    ]);
    for (const [url, document] of [
      [paths[0], authorizationServer],
      [paths[1], mcp],
    ] as const) {
      const response = await app.inject({ method: 'GET', url });
      expect(response.statusCode).toBe(200);
      expect(response.headers['cache-control']).toBe('public, max-age=300');
      expect(response.headers['content-type']).toMatch(/^application\/json/);
      expect(response.json()).toEqual(document);
    }
    await app.close();
  });

  it('serves only what it is given, with the cache lifetime asked for', async () => {
    const app = Fastify();
    registerOAuthMetadataRoutes(app, { resources: [mcp], maxAgeSeconds: 60 });
    const resource = await app.inject({
      method: 'GET',
      url: '/.well-known/oauth-protected-resource/mcp',
    });
    expect(resource.headers['cache-control']).toBe('public, max-age=60');
    const server = await app.inject({
      method: 'GET',
      url: '/.well-known/oauth-authorization-server',
    });
    expect(server.statusCode).toBe(404);
    await app.close();
  });

  it('refuses a document outside the profile when registering', () => {
    expect(() =>
      registerOAuthMetadataRoutes(Fastify(), {
        authorizationServer: {
          ...authorizationServer,
          code_challenge_methods_supported: ['plain'],
        } as never,
      }),
    ).toThrow();
  });

  it('refuses two documents on one path', () => {
    expect(() =>
      registerOAuthMetadataRoutes(Fastify(), { resources: [mcp, mcp] }),
    ).toThrow('share a path');
  });
});
