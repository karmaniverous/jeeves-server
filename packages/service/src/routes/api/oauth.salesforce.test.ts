import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { buildReply, buildRoutes } from './oauth.testHelpers.js';

let tmpDir: string;
let mockConfig: Record<string, unknown> | null = null;

vi.mock('../../config/index.js', () => ({
  getConfig: () => mockConfig,
}));

const HOUR = 3600;
const credFile = () => path.join(tmpDir, 'salesforce-org-oauth2.json');

/** Write the credential, obtained `ageSeconds` ago. */
function writeCred(ageSeconds: number, fields: Record<string, unknown> = {}) {
  fs.writeFileSync(
    credFile(),
    JSON.stringify({
      provider: 'salesforce',
      account: 'org',
      access_token: 'old',
      refresh_token: 'r1',
      token_type: 'Bearer',
      obtained_at: new Date(Date.now() - ageSeconds * 1000).toISOString(),
      tokenUrl: 'https://login.example.com/token',
      clientId: 'cid',
      clientSecret: 'csecret',
      extra: {
        instance_url: 'https://old.my.example.com',
        id_token: 'jwt',
        signature: 's1',
      },
      ...fields,
    }),
  );
}

/** Call a credential route. */
async function call(
  route: '/api/oauth/token' | '/api/oauth/status',
  extra: Record<string, string> = {},
) {
  const routes = await buildRoutes();
  const { reply, capture } = buildReply();
  await routes[route].handler(
    {
      query: { provider: 'salesforce', account: 'org', ...extra },
      accessMode: 'insider',
    },
    reply,
  );
  return capture;
}

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jeeves-oauth-sf-'));
  mockConfig = {
    oauth: {
      credentialDir: tmpDir,
      providers: {
        salesforce: {
          authUrl: 'https://login.example.com/authorize',
          tokenUrl: 'https://login.example.com/token',
          pkce: true,
          defaultScopes: [],
          defaultExpiresIn: HOUR,
        },
      },
    },
  };
});

afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('concurrent refreshes', () => {
  it(
    'refresh once: the second call uses the first call\u2019s token',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'Two refreshes at once use up the same token, so the account has to be connected again.',
      },
    },
    async () => {
      let release: () => void = () => undefined;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      const fetch = vi.fn().mockImplementation(async () => {
        await gate;
        return {
          ok: true,
          json: () => Promise.resolve({ access_token: 'new' }),
        };
      });
      vi.stubGlobal('fetch', fetch);
      writeCred(HOUR + 60);

      const both = Promise.all([
        call('/api/oauth/token'),
        call('/api/oauth/token'),
      ]);
      // Let both calls read the expired file before the refresh answers.
      await new Promise((resolve) => setTimeout(resolve, 50));
      release();
      const [a, b] = await both;
      expect(fetch).toHaveBeenCalledTimes(1);
      expect(a.body).toMatchObject({ access_token: 'new' });
      expect(b.body).toMatchObject({ access_token: 'new' });
    },
  );
});
