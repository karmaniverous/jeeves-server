import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import type { FastifyError, FastifyRequest } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { scopesAt } from '../../auth/scopeLevels.js';
import type { NormalizedScopes } from '../../config/types.js';

// Must set tmpDir before mocks reference it
let tmpDir: string;
/** PlantUML jar for the next test: with one, PDF and EPS are offered. */
let jarPath: string | undefined;

vi.mock('../../config/index.js', () => ({
  getConfig: () => ({ roots: {}, plantuml: { jarPath } }),
}));

// Text files go to the watcher through the loader: no rendering here.
vi.mock('../../services/watcherRender.js', () => ({
  renderViaWatcher: () => Promise.resolve({ status: 'none' }),
}));

vi.mock('../../util/platform.js', () => ({
  getRoots: () => ({}),
  urlPathToFs: (reqPath: string) => {
    // Simple mock: treat first segment as root name, rest as path
    const parts = reqPath.split('/');
    if (parts[0] === 'test') return path.join(tmpDir, ...parts.slice(1));
    return null;
  },
}));

const { linkInfoHandlers } = await import('./linkInfo.js');

describe('GET /api/link-info', () => {
  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jeeves-linkinfo-'));
    jarPath = undefined;
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  async function callHandler(
    urlPath: string,
    accessMode = 'insider',
    insiderScopes: NormalizedScopes | null = null,
  ): Promise<Record<string, unknown>> {
    const fakeRequest: object = {
      accessMode,
      scopes: scopesAt(insiderScopes, 'read'),
    };
    try {
      const { body } = await linkInfoHandlers.linkInfo(
        { params: { '*': urlPath }, query: {}, body: {} },
        fakeRequest as FastifyRequest,
      );
      return body;
    } catch (err) {
      const { statusCode, code, message } = err as FastifyError;
      return { status: statusCode, code, message };
    }
  }

  describe('scoped insider', () => {
    // Allowed: test/content/**, so `test` is navigable but its files are not.
    const scopes: NormalizedScopes = {
      allow: ['/test/content/**'],
      deny: [],
      explicitAllow: [],
      explicitDeny: [],
    };

    it(
      'refuses a file inside a navigable ancestor with 403',
      {
        meta: {
          harm: 'access',
          catches:
            "The page about a file's links tells about a file that the person may not see.",
        },
      },
      async () => {
        fs.writeFileSync(path.join(tmpDir, 'secret.md'), 'x');
        const res = await callHandler('test/secret.md', 'insider', scopes);
        expect(res).toEqual({
          status: 403,
          code: 'SERVER_OUT_OF_SCOPE',
          message: 'Path is outside your access scope',
        });
      },
    );
  });
});
