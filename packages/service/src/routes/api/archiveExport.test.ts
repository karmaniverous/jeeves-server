import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { type FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { scopesAt } from '../../auth/scopeLevels.js';
import type { AccessMode, NormalizedScopes } from '../../config/types.js';
import { serverError, testApp } from '../../testing/testApp.js';

const config = { maxZipSizeMb: 1 };
vi.mock('../../config/index.js', () => ({ getConfig: () => config }));

const { directoryArchive } = await import('./archiveExport.js');

const noSecrets: NormalizedScopes = {
  allow: ['/j/**'],
  deny: ['/j/docs/secrets/**'],
  explicitAllow: [],
  explicitDeny: [],
};

let tmpDir = '';

function write(rel: string, content: string | Buffer) {
  const p = path.join(tmpDir, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, content);
}

/** The app; `scopes` undefined leaves the request without a scope list. */
async function buildApp(
  accessMode: AccessMode,
  scopes: NormalizedScopes | null | undefined,
  format: 'zip' | 'tar' = 'tar',
  dirName = 'docs',
): Promise<FastifyInstance> {
  const app = testApp();
  app.get('/archive', async (request, reply) => {
    request.accessMode = accessMode;
    if (scopes !== undefined) request.scopes = scopesAt(scopes, 'read');
    const { body, headers } = directoryArchive(
      request,
      path.join(tmpDir, dirName),
      `j/${dirName}`,
      format,
    );
    return reply.headers(headers ?? {}).send(body);
  });
  await app.ready();
  return app;
}

describe('directoryArchive', () => {
  let app: FastifyInstance;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jeeves-archive-'));
    write('docs/readme.md', 'public');
    write('docs/secrets/key.pem', 'TOP-SECRET-CONTENT');
    config.maxZipSizeMb = 1;
  });

  afterEach(async () => {
    await app.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it(
    'requires insider access',
    {
      meta: {
        harm: 'access',
        catches: 'A share link can download a whole folder as an archive.',
      },
    },
    async () => {
      app = await buildApp('outsider', null);
      const res = await app.inject({ url: '/archive' });
      expect(res.statusCode).toBe(403);
    },
  );

  it(
    'omits denied entries (names and content) for a scoped insider',
    {
      meta: {
        harm: 'access',
        catches: 'An archive holds files that the person may not see.',
      },
    },
    async () => {
      app = await buildApp('insider', noSecrets);
      const res = await app.inject({ url: '/archive' });
      expect(res.statusCode).toBe(200);
      expect(res.body).toContain('docs/readme.md');
      expect(res.body).not.toContain('secrets');
      expect(res.body).not.toContain('TOP-SECRET-CONTENT');
    },
  );

  describe('size limit', () => {
    beforeEach(() => {
      // 2 MB of denied content; the permitted content is tiny.
      write('docs/secrets/big.bin', Buffer.alloc(2 * 1024 * 1024));
    });

    it(
      'rejects with 413 when the archived content exceeds the limit',
      {
        meta: {
          harm: 'outage',
          catches:
            'An archive of a huge folder keeps the server busy without end.',
        },
      },
      async () => {
        app = await buildApp('insider', null);
        const res = await app.inject({ url: '/archive' });
        expect(res.statusCode).toBe(413);
        expect(res.json()).toEqual(
          serverError(
            'SERVER_ARCHIVE_TOO_LARGE',
            'Directory too large for archive export (2MB, max 1MB)',
          ),
        );
      },
    );
  });
});
