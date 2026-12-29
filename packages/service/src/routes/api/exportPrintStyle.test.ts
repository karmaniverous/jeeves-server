import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { type FastifyInstance } from 'fastify';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { normalizeScopes } from '../../config/resolveScopes.js';
import { RESTRICTED_RENDER_HEADER } from '../../services/renderPolicy.js';
import { MACHINE_SEED, makeRuntimeConfig } from '../../testing/authFixture.js';
import { catalogRoutes } from '../../testing/catalogRoutes.js';
import { testApp } from '../../testing/testApp.js';
import { computeInsiderKey } from '../../util/crypto.js';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'export-print-style-'));
const docsDir = path.join(tmpDir, 'docs');
const mdFile = path.join(docsDir, 'a.md');
const cacheDir = path.join(tmpDir, 'cache');
const styleDir = path.join(tmpDir, 'styles');
const cssFile = path.join(styleDir, 'brief.css');

const config = makeRuntimeConfig({
  overrides: {
    internalInsiderKey: computeInsiderKey('internal-seed-316'),
    printStyles: {
      brief: { css: cssFile, page: { format: 'Letter' } },
      broken: { css: path.join(styleDir, 'missing.css') },
    },
  },
});

const exportPageMock = vi.hoisted(() => vi.fn());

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
vi.mock('../../util/platform.js', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getRoots: () => [],
  urlPathToFs: (urlPath: string) =>
    path.join(tmpDir, urlPath.replace(/^\/?r\/?/, '')),
}));

const { addAccessHook } = await import('../../api/accessHook.js');
const { exportHandlers } = await import('./export.js');
const { initExportCache } = await import('../../services/exportCache.js');

const KEY = `k=${computeInsiderKey(MACHINE_SEED)}`;
let app: FastifyInstance;
let renders = 0;

/** Write `a.md` with a front-matter `jeeves` block. */
const writeDoc = (jeeves: string) => {
  fs.writeFileSync(mdFile, `---\ntitle: A\n${jeeves}\n---\n# A\n`);
};

/** Export `a.md`; answers the body and `X-Print-Style`. */
const exportDoc = async (format = 'pdf') => {
  const res = await app.inject(
    `/api/export/r/docs/a.md?format=${format}&${KEY}`,
  );
  expect(res.statusCode).toBe(200);
  return { body: res.body, style: res.headers['x-print-style'] };
};

beforeAll(async () => {
  initExportCache(cacheDir);
  app = testApp();
  await app.register(async (api) => {
    addAccessHook(api);
    await api.register(catalogRoutes(exportHandlers));
  });
  await app.ready();
});

beforeEach(() => {
  for (const dir of [docsDir, cacheDir, styleDir]) {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(cssFile, 'h1 { color: navy !important; }');
  renders = 0;
  exportPageMock.mockReset();
  exportPageMock.mockImplementation(() =>
    Promise.resolve(Buffer.from(`render ${String(++renders)}`)),
  );
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterAll(async () => {
  await app.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('print styles through the export route (#316)', () => {
  it(
    'renders for the scopes of the caller, and caches each apart',
    {
      meta: {
        harm: 'access',
        catches:
          'A PDF made for one person is given to another, with pictures that they may not see.',
      },
    },
    async () => {
      writeDoc('author: x');
      expect((await exportDoc()).body).toBe('render 1');
      const mayRead = () =>
        (
          exportPageMock.mock.lastCall?.[0] as {
            mayRead: (urlPath: string) => boolean;
          }
        ).mayRead;
      expect(mayRead()('/r/private/i.png')).toBe(true);
      const seed = 'scoped-seed-316';
      config.resolvedKeys.push({
        name: 'scoped',
        seed,
        scopes: normalizeScopes(['/r/docs/**']),
      });
      try {
        const { body } = await app.inject(
          `/api/export/r/docs/a.md?format=pdf&k=${computeInsiderKey(seed)}`,
        );
        expect(body).toBe('render 2');
        expect(mayRead()('/r/docs/i.png')).toBe(true);
        expect(mayRead()('/r/private/i.png')).toBe(false);
      } finally {
        config.resolvedKeys.pop();
      }
      expect((await exportDoc()).body).toBe('render 1');
    },
  );

  it(
    'renders for a restricted caller, and caches it apart',
    {
      meta: {
        harm: 'access',
        catches:
          'A PDF whose diagrams include local files is given to Claude, which may not read those.',
      },
    },
    async () => {
      writeDoc('author: x');
      expect((await exportDoc()).body).toBe('render 1');
      const res = await app.inject({
        url: `/api/export/r/docs/a.md?format=pdf&${KEY}`,
        headers: { [RESTRICTED_RENDER_HEADER]: '1' },
      });
      expect(res.body).toBe('render 2');
    },
  );
});
