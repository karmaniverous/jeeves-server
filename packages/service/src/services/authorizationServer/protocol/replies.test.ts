// @vitest-environment node
import Fastify, { type FastifyReply } from 'fastify';
import { describe, expect, it } from 'vitest';

import { oauthErrorReply, oauthErrorStatus, tokenReply } from './replies.js';
import type { OAuthErrorBody, TokenResponse } from './schemas.js';

const tokens: TokenResponse = {
  access_token: 'a'.repeat(43),
  token_type: 'Bearer',
  expires_in: 3600,
  refresh_token: 'r'.repeat(43),
  scope: 'write',
};

/** Answer one request with `send`. */
async function answer(send: (reply: FastifyReply) => unknown) {
  const app = Fastify();
  app.post('/t', (_request, reply) => send(reply));
  const response = await app.inject({ method: 'POST', url: '/t' });
  await app.close();
  return response;
}

describe('oauthErrorReply', () => {
  it('sends the body with 400 and no-store', async () => {
    const error: OAuthErrorBody = {
      error: 'invalid_grant',
      error_description: 'code used',
    };
    const response = await answer((reply) => oauthErrorReply(reply, error));
    expect(response.statusCode).toBe(400);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.headers.pragma).toBe('no-cache');
    expect(response.headers['content-type']).toMatch(/^application\/json/);
    expect(response.json()).toEqual(error);
  });

  it('refuses to send a malformed body', async () => {
    const response = await answer((reply) =>
      oauthErrorReply(reply, { error: 'nope' } as never),
    );
    expect(response.statusCode).toBe(500);
    expect(response.json()).not.toHaveProperty('error', 'nope');
  });
});

describe('oauthErrorStatus', () => {
  it.each([
    ['invalid_request', 400],
    ['invalid_client', 400],
    ['invalid_grant', 400],
    ['invalid_target', 400],
    ['unsupported_grant_type', 400],
    ['server_error', 500],
    ['temporarily_unavailable', 503],
  ] as const)('%s → %s', (code, status) => {
    expect(oauthErrorStatus(code)).toBe(status);
  });
});

describe('tokenReply', () => {
  it('sends the token reply with 200 and no-store', async () => {
    const response = await answer((reply) => tokenReply(reply, tokens));
    expect(response.statusCode).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.headers.pragma).toBe('no-cache');
    expect(response.json()).toEqual(tokens);
  });

  it('refuses to send a reply without a refresh token', async () => {
    const partial = { ...tokens, refresh_token: undefined };
    const response = await answer((reply) =>
      tokenReply(reply, partial as unknown as TokenResponse),
    );
    expect(response.statusCode).toBe(500);
    expect(response.body).not.toContain(tokens.access_token);
  });
});
