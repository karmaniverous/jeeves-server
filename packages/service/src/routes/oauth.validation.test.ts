import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { clearAllPending } from '../services/oauthState.js';
import { buildFastify, buildReply } from './oauth.testHelpers.js';

let tmpDir: string;
let mockConfig: Record<string, unknown> | null = null;

vi.mock('../config/index.js', () => ({
  getConfig: () => mockConfig,
}));

const { oauthRoute } = await import('./oauth.js');

describe('GET /oauth/callback', () => {
  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jeeves-oauth-cb-'));
    mockConfig = {
      branding: { name: 'Acme Docs' },
      oauth: {
        credentialDir: tmpDir,
        providers: {},
      },
    };
  });

  afterEach(() => {
    clearAllPending();
    fs.rmSync(tmpDir, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  async function getHandler() {
    const { routes, instance } = buildFastify();
    await oauthRoute(instance as FastifyInstance, {});
    return routes['/oauth/callback'].handler;
  }

  it(
    'escapes what the provider sends back',
    {
      meta: {
        harm: 'access',
        catches:
          "A provider's error text can carry a script that runs on the page.",
      },
    },
    async () => {
      const handler = await getHandler();
      const { reply } = buildReply();
      const result = (await handler(
        {
          query: {
            error: 'x',
            error_description: '<script>alert(1)</script>',
          },
        },
        reply,
      )) as string;
      expect(result).not.toContain('<script>');
      expect(result).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    },
  );
});
