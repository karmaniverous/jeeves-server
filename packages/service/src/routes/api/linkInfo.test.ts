import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import type { FastifyError } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { scopeListOf } from '../../auth/scopeAccess.js';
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
    const fakeRequest = { accessMode, scopes: scopeListOf(insiderScopes) };
    try {
      const { body } = await linkInfoHandlers.linkInfo(
        { params: { '*': urlPath }, query: {}, body: {} },
        fakeRequest as never,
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

    it('refuses a file inside a navigable ancestor with 403', async () => {
      fs.writeFileSync(path.join(tmpDir, 'secret.md'), 'x');
      const res = await callHandler('test/secret.md', 'insider', scopes);
      expect(res).toEqual({
        status: 403,
        code: 'SERVER_OUT_OF_SCOPE',
        message: 'Path is outside your access scope',
      });
    });

    it('still describes the navigable ancestor directory', async () => {
      fs.mkdirSync(path.join(tmpDir, 'content'));
      const res = await callHandler('test', 'insider', scopes);
      expect(res).toMatchObject({ exists: true, isDirectory: true });
    });

    it('describes an in-scope file', async () => {
      fs.mkdirSync(path.join(tmpDir, 'content'));
      fs.writeFileSync(path.join(tmpDir, 'content', 'a.md'), 'x');
      const res = await callHandler('test/content/a.md', 'insider', scopes);
      expect(res).toMatchObject({
        exists: true,
        rawUrl: '/api/raw/test/content/a.md',
      });
    });
  });

  it('returns exists: false for non-existent path', async () => {
    const res = await callHandler('test/doesnotexist.md');
    expect(res).toEqual({ exists: false });
  });

  it('returns directory links with ZIP and Tar for insiders (#294)', async () => {
    fs.mkdirSync(path.join(tmpDir, 'folder'));
    const res = await callHandler('test/folder');
    expect(res.exists).toBe(true);
    expect(res.isDirectory).toBe(true);
    expect(res.rawUrl).toBe(null);
    expect(res.downloadUrl).toBe(null);
    expect(res.exportLinks).toEqual([
      { format: 'zip', url: '/api/export/test/folder?format=zip' },
      { format: 'tar', url: '/api/export/test/folder?format=tar' },
    ]);
  });

  it('omits archives for directories if outsider', async () => {
    fs.mkdirSync(path.join(tmpDir, 'folder'));
    const res = await callHandler('test/folder', 'outsider');
    expect(res.exportLinks).toEqual([]);
  });

  it('returns markdown export links (pdf + docx)', async () => {
    fs.writeFileSync(path.join(tmpDir, 'doc.md'), '# hello');
    const res = await callHandler('test/doc.md');
    expect(res.rawUrl).toBe('/api/raw/test/doc.md');
    const links = res.exportLinks as { format: string }[];
    expect(links.map((l) => l.format)).toEqual(['pdf', 'docx']);
  });

  it('returns mermaid export links', async () => {
    fs.writeFileSync(path.join(tmpDir, 'diag.mmd'), 'graph TD; A-->B');
    const res = await callHandler('test/diag.mmd');
    const links = res.exportLinks as { format: string }[];
    expect(links.map((l) => l.format)).toEqual(['svg', 'png', 'pdf']);
  });

  it.each([
    ['without', undefined, ['svg', 'png']],
    ['with', '/tools/plantuml.jar', ['svg', 'png', 'pdf', 'eps']],
  ])(
    'returns plantuml export links %s a local jar',
    async (_with, jar, formats) => {
      jarPath = jar;
      fs.writeFileSync(
        path.join(tmpDir, 'diag.puml'),
        '@startuml\nA->B\n@enduml',
      );
      const res = await callHandler('test/diag.puml');
      expect(res.exportLinks).toEqual(
        formats.map((format) => ({
          format,
          url: `/api/plantuml-export/test/diag.puml?format=${format}`,
        })),
      );
    },
  );

  it('returns no export links for plain files', async () => {
    fs.writeFileSync(path.join(tmpDir, 'data.json'), '{}');
    const res = await callHandler('test/data.json');
    expect(res.rawUrl).toBe('/api/raw/test/data.json');
    expect(res.downloadUrl).toBe('/api/raw/test/data.json?download=1');
    expect(res.exportLinks).toEqual([]);
  });
});
