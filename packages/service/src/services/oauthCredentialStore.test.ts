import { describe, expect, it } from 'vitest';

import { type CredentialFile, publicExtra } from './oauthCredentialStore.js';

const NOW = new Date('2026-10-14T12:00:00.000Z');

function cred(overrides: Partial<CredentialFile> = {}): CredentialFile {
  return {
    provider: 'github',
    account: 'me',
    access_token: 'old-token',
    refresh_token: 'old-refresh',
    expires_in: 3600,
    token_type: 'Bearer',
    scope: 'repo',
    obtained_at: NOW.toISOString(),
    tokenUrl: 'https://auth.example.com/token',
    clientId: 'cid',
    clientSecret: 'secret',
    ...overrides,
  };
}

describe('publicExtra (#275)', () => {
  it(
    'never returns a token, nested ones included',
    {
      meta: {
        harm: 'secrets',
        catches: 'The page about an account shows its tokens.',
      },
    },
    () => {
      const extra = {
        ok: true,
        id_token: 'jwt',
        authed_user: { id: 'U1', access_token: 'xoxp', refresh_token: 'r' },
        teams: [{ id: 'T1', access_token: 'xoxb' }],
      };
      expect(publicExtra(cred({ extra }))).toEqual({
        ok: true,
        authed_user: { id: 'U1' },
        teams: [{ id: 'T1' }],
      });
    },
  );
});
