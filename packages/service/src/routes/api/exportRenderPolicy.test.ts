/**
 * Export render-policy tokens (next-content-safety.md, Export renders): a PDF/DOCX export page renders with `_internal`, so the handler issues a token for the requester's PlantUML policy, puts it on the page URL, and ends it when the render is done; the export cache key follows the policy.
 *
 * @packageDocumentation
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { type FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import {
  INSIDER_SEED,
  MACHINE_SEED,
  makeRuntimeConfig,
  scopes,
} from '../../testing/authFixture.js';
import { catalogRoutes } from '../../testing/catalogRoutes.js';
import { testApp } from '../../testing/testApp.js';
import {
  computeInsiderKey,
  computeOutsiderKeyWithExpiry,
} from '../../util/crypto.js';

const config = makeRuntimeConfig({
  machineScopes: scopes(['/r/**']),
  overrides: {
    internalInsiderKey: computeInsiderKey('internal-seed-0123456789'),
  },
});
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'export-policy-'));
const mdFile = path.join(tmpDir, 'a.md');
fs.writeFileSync(mdFile, '# A\n');

const exportPageMock = vi.hoisted(() => vi.fn());
const cacheExportMock = vi.hoisted(() => vi.fn());

vi.mock('../../config/index.js', () => ({
  getConfig: () => config,
  resetConfig: vi.fn(),
}));
vi.mock('@karmaniverous/jeeves', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getBindAddress: () => '127.0.0.1',
}));
vi.mock('../../services/eventQueue.js', () => ({ appendEvent: vi.fn() }));
vi.mock('../../services/export.js', () => ({ exportPage: exportPageMock }));
vi.mock('../../services/exportCache.js', () => ({
  cacheExport: cacheExportMock,
  getCachedExport: () => null,
}));
vi.mock('../../util/platform.js', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getRoots: () => [],
  urlPathToFs: () => mdFile,
}));

const { addAccessHook } = await import('../../api/accessHook.js');
const { exportHandlers } = await import('./export.js');
const { redeemRenderPolicyToken } =
  await import('../../services/renderPolicyTokens.js');

let app: FastifyInstance;

beforeAll(async () => {
  app = testApp();
  await app.register(async (api) => {
    addAccessHook(api);
    await api.register(catalogRoutes(exportHandlers));
  });
  await app.ready();
});

afterAll(async () => {
  await app.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

/** Export with `query`; the page URL's token, its policy during the render, the cache key. */
async function exportAs(query: string) {
  exportPageMock.mockReset();
  cacheExportMock.mockReset();
  let during: string | undefined;
  exportPageMock.mockImplementationOnce(({ url }: { url: string }) => {
    const token = new URL(url).searchParams.get('renderPolicy') ?? '';
    during = redeemRenderPolicyToken(token);
    return Promise.resolve(Buffer.from('%PDF'));
  });
  const res = await app.inject(`/api/export/r/a.md?format=pdf&${query}`);
  expect(res.statusCode).toBe(200);
  const [{ url }] = exportPageMock.mock.calls[0] as [{ url: string }];
  const token = new URL(url).searchParams.get('renderPolicy') ?? '';
  const [{ key: cacheKey }] = cacheExportMock.mock.calls[0] as [
    { key: string },
  ];
  return { token, during, after: redeemRenderPolicyToken(token), cacheKey };
}

describe('export render-policy token', () => {
  it("carries the requester's policy for the render only, and keys the cache by it", async () => {
    // A share link signed by an unscoped insider; a scoped machine key.
    const exp = '4102444800000';
    const unscoped = await exportAs(
      `k=${computeOutsiderKeyWithExpiry(INSIDER_SEED, '/r/a.md', exp)}&exp=${exp}`,
    );
    const scoped = await exportAs(`k=${computeInsiderKey(MACHINE_SEED)}`);
    expect(unscoped.token).toMatch(/^[a-f0-9]{64}$/);
    expect(unscoped.during).toBe('unrestricted');
    expect(scoped.during).toBe('restricted');
    // Ended with the render: a later use is narrowest.
    expect(unscoped.after).toBe('restricted');
    expect(scoped.token).not.toBe(unscoped.token);
    expect(scoped.cacheKey).not.toBe(unscoped.cacheKey);
  });
});
