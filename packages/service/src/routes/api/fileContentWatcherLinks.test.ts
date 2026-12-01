/**
 * `fileContent` `links=1` on a document jeeves-watcher renders as Markdown (Decision 75): the links listed are those of the Markdown the web view shows, not of the file's own text. The watcher and the renderer are mocked.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { catalogRoutes } from '../../testing/catalogRoutes.js';
import { testApp } from '../../testing/testApp.js';
import type * as Platform from '../../util/platform.js';

let tmpDir = '';

vi.mock('../../config/index.js', () => ({ getConfig: () => ({ roots: {} }) }));
vi.mock('../../util/platform.js', async (importOriginal) => ({
  ...(await importOriginal<typeof Platform>()),
  getRoots: () => [],
  urlPathToFs: (reqPath: string) => {
    const [root, ...rest] = reqPath.replace(/^\/+/, '').split('/');
    return root === 'j' ? path.join(tmpDir, ...rest) : null;
  },
  breadcrumbParts: () => [],
}));
vi.mock('./fileRender.js', () => ({
  renderMarkdownContent: () => ({ html: '<p>r</p>', headings: [] }),
}));
vi.mock('../../services/watcherRender.js', () => ({
  renderViaWatcher: () => ({
    status: 'rendered',
    data: {
      renderAs: 'md',
      content: 'See [the notes](notes.md).',
      rules: ['json-rule'],
      metadata: {},
    },
  }),
}));

const { fileContentHandlers } = await import('./fileContent.js');

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jeeves-links-'));
  fs.writeFileSync(path.join(tmpDir, 'n.json'), '{"see": "[x](n.json)"}');
  fs.writeFileSync(path.join(tmpDir, 'notes.md'), '# Notes\n');
});

afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

it("lists the links of the watcher's Markdown, not of the file's text", async () => {
  const app = testApp();
  app.addHook('preHandler', (request, _reply, done) => {
    request.accessMode = 'insider';
    done();
  });
  await app.register(catalogRoutes(fileContentHandlers));
  const res = await app.inject({ url: '/api/file/j/n.json?links=1' });
  expect(res.json()).toMatchObject({
    type: 'markdown',
    content: '{"see": "[x](n.json)"}',
    links: [{ href: 'notes.md', path: '/j/notes.md' }],
  });
  await app.close();
});
