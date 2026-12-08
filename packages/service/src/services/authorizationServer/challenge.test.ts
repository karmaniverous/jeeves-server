import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { grantConfig } from '../../testing/authorizationServerFixture.js';
import { challengeHeaders, unauthorizedFor } from './challenge.js';
import {
  startAuthorizationServer,
  stopAuthorizationServer,
} from './runtime.js';

const metadata =
  'https://docs.example.com/.well-known/oauth-protected-resource/mcp';

describe('the bearer challenge', () => {
  let dir: string;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'challenge-'));
  });
  afterEach(() => {
    stopAuthorizationServer();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('is absent while the authorization server is off', () => {
    const config = grantConfig(dir);
    expect(challengeHeaders(config, 'mcp', true)).toBeUndefined();
    const error = unauthorizedFor(config, 'mcp', true, 'nope');
    expect(error).not.toHaveProperty('headers');
    expect(error).toMatchObject({ statusCode: 401, message: 'nope' });
  });

  it('points at the resource metadata, with invalid_token when a token was sent', async () => {
    const config = grantConfig(dir);
    await startAuthorizationServer(config);
    expect(challengeHeaders(config, 'mcp', false)).toEqual({
      'www-authenticate': `Bearer resource_metadata="${metadata}"`,
    });
    expect(unauthorizedFor(config, 'mcp', true, 'nope')).toMatchObject({
      statusCode: 401,
      code: 'SERVER_UNAUTHORIZED',
      headers: {
        'www-authenticate': `Bearer resource_metadata="${metadata}", error="invalid_token"`,
      },
    });
  });

  it('is absent when the resource has no URL (no public origin)', async () => {
    const config = grantConfig(dir);
    await startAuthorizationServer(config);
    const noOrigin = { ...config, publicUrl: undefined };
    expect(challengeHeaders(noOrigin, 'mcp', true)).toBeUndefined();
  });
});
