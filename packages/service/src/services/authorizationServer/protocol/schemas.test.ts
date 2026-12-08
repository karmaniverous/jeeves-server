import { OAuthClientMetadataSchema } from '@modelcontextprotocol/core';
import { describe, expect, it } from 'vitest';

import { CHATGPT_CLIENT_DOCUMENT } from '../../../testing/chatgptClientDocument.js';
import {
  authorizationServerMetadataSchema,
  clientMetadataSchema,
  oauthErrorSchema,
  protectedResourceMetadataSchema,
  tokenResponseSchema,
} from './schemas.js';

const issuer = 'https://files.example.com';

/** Spec §6.1, as published. */
const asMetadata = {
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

/** Spec §6.2, as published. */
const prMetadata = {
  resource: `${issuer}/mcp`,
  authorization_servers: [issuer],
  scopes_supported: ['read', 'write', 'destructive'],
  bearer_methods_supported: ['header'],
  resource_name: 'Files',
};

const clientId = 'https://claude.ai/oauth/claude-client.json';
const cimd = {
  client_id: clientId,
  client_name: 'Claude',
  redirect_uris: ['https://claude.ai/api/mcp/auth_callback'],
  token_endpoint_auth_method: 'none',
};

describe('authorizationServerMetadataSchema', () => {
  it('accepts the document of spec §6.1', () => {
    expect(authorizationServerMetadataSchema.parse(asMetadata)).toEqual(
      asMetadata,
    );
  });

  it.each([
    ['an http issuer', { issuer: 'http://files.example.com' }],
    ['plain PKCE', { code_challenge_methods_supported: ['plain', 'S256'] }],
    ['the implicit grant', { response_types_supported: ['code', 'token'] }],
    [
      'a client secret',
      { token_endpoint_auth_methods_supported: ['client_secret_basic'] },
    ],
    ['no revocation endpoint', { revocation_endpoint: undefined }],
    [
      'no iss parameter',
      { authorization_response_iss_parameter_supported: false },
    ],
    ['no CIMD', { client_id_metadata_document_supported: undefined }],
    ['no scopes', { scopes_supported: [] }],
  ])('refuses %s', (_name, change) => {
    expect(
      authorizationServerMetadataSchema.safeParse({ ...asMetadata, ...change })
        .success,
    ).toBe(false);
  });
});

describe('protectedResourceMetadataSchema', () => {
  it('accepts the document of spec §6.2', () => {
    expect(protectedResourceMetadataSchema.parse(prMetadata)).toEqual(
      prMetadata,
    );
  });

  it.each([
    ['no authorization server', { authorization_servers: [] }],
    ['an http resource', { resource: 'http://files.example.com/mcp' }],
    ['tokens in the query', { bearer_methods_supported: ['header', 'query'] }],
  ])('refuses %s', (_name, change) => {
    expect(
      protectedResourceMetadataSchema.safeParse({ ...prMetadata, ...change })
        .success,
    ).toBe(false);
  });
});

describe('clientMetadataSchema', () => {
  it('keeps client_id, which core strips', () => {
    expect(OAuthClientMetadataSchema.parse(cimd)).not.toHaveProperty(
      'client_id',
    );
    expect(clientMetadataSchema.parse(cimd).client_id).toBe(clientId);
  });

  it.each([
    ['no client_id', { client_id: undefined }],
    ['an http client_id', { client_id: 'http://claude.ai/client.json' }],
    ['no redirect URI', { redirect_uris: [] }],
    ['a client secret', { token_endpoint_auth_method: 'client_secret_post' }],
    [
      'another method with none not among those supported',
      {
        token_endpoint_auth_method: 'private_key_jwt',
        token_endpoint_auth_methods_supported: ['private_key_jwt'],
      },
    ],
    [
      'another method with a supported list that is not an array',
      {
        token_endpoint_auth_method: 'private_key_jwt',
        token_endpoint_auth_methods_supported: 'none',
      },
    ],
    [
      'another method with no supported list',
      { token_endpoint_auth_method: 'private_key_jwt' },
    ],
    ['a javascript: redirect URI', { redirect_uris: ['javascript:alert(1)'] }],
  ])('refuses %s', (_name, change) => {
    expect(clientMetadataSchema.safeParse({ ...cimd, ...change }).success).toBe(
      false,
    );
  });

  it('keeps none, and a document with no method, as they are', () => {
    expect(clientMetadataSchema.parse(cimd).token_endpoint_auth_method).toBe(
      'none',
    );
    expect(
      clientMetadataSchema.parse({
        ...cimd,
        token_endpoint_auth_method: undefined,
      }).token_endpoint_auth_method,
    ).toBeUndefined();
  });

  it("accepts ChatGPT's document as fetched, as a public client (Decision 161)", () => {
    const metadata = clientMetadataSchema.parse(CHATGPT_CLIENT_DOCUMENT);
    expect(metadata.client_id).toBe(CHATGPT_CLIENT_DOCUMENT.client_id);
    expect(metadata.client_name).toBe('ChatGPT');
    expect(metadata.redirect_uris).toEqual(
      CHATGPT_CLIENT_DOCUMENT.redirect_uris,
    );
    expect(metadata.token_endpoint_auth_method).toBe('none');
  });
});

describe('tokenResponseSchema', () => {
  const reply = {
    access_token: 'a'.repeat(43),
    token_type: 'Bearer',
    expires_in: 3600,
    refresh_token: 'r'.repeat(43),
    scope: 'write offline_access',
  };

  it('accepts the reply of spec §6.4', () => {
    expect(tokenResponseSchema.parse(reply)).toEqual(reply);
  });

  it.each([
    ['no refresh token', { refresh_token: undefined }],
    ['no scope', { scope: undefined }],
    ['another token type', { token_type: 'DPoP' }],
    ['a fractional lifetime', { expires_in: 1.5 }],
  ])('refuses %s', (_name, change) => {
    expect(tokenResponseSchema.safeParse({ ...reply, ...change }).success).toBe(
      false,
    );
  });
});

describe('oauthErrorSchema', () => {
  it('accepts an RFC 6749 body', () => {
    const body = { error: 'invalid_grant', error_description: 'code used' };
    expect(oauthErrorSchema.parse(body)).toEqual(body);
  });

  it.each([
    ['an unknown code', { error: 'nope' }],
    [
      'a quote in the description',
      { error: 'invalid_grant', error_description: 'a"b' },
    ],
    [
      'a backslash in the description',
      { error: 'invalid_grant', error_description: 'a\\b' },
    ],
    ['an unknown key', { error: 'invalid_grant', detail: 'x' }],
  ])('refuses %s', (_name, body) => {
    expect(oauthErrorSchema.safeParse(body).success).toBe(false);
  });
});
