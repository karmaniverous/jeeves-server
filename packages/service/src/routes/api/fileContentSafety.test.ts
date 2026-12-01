/**
 * `GET /api/file/*` content safety (Decisions 54, 62): an SVG file gains
 * `html`, the file through the sanitizer, unless `raw`; a diagram's SVG and
 * a CSV table are sanitized; `content` stays as the file is.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { type FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type * as Csv from '../../services/csv.js';
import { catalogRoutes } from '../../testing/catalogRoutes.js';
import { testApp } from '../../testing/testApp.js';

let tmpDir = '';

vi.mock('../../config/index.js', () => ({ getConfig: () => ({ roots: {} }) }));
vi.mock('../../util/platform.js', () => ({
  getRoots: () => [],
  urlPathToFs: (reqPath: string) => {
    const [root, ...rest] = reqPath.split('/');
    return root === 'j' ? path.join(tmpDir, ...rest) : null;
  },
  breadcrumbParts: () => [],
}));

const PLANTED =
  '<svg onload="alert(1)"><script>alert(2)</script><text>t</text></svg>';
const CLEAN = '<svg xmlns="http://www.w3.org/2000/svg"><text>t</text></svg>';

const renderMermaidSvg = vi.hoisted(() => vi.fn());
vi.mock('../../services/diagramCache.js', () => ({
  diagramKey: () => 'key',
  policyKey: (key: string) => key,
  getOrRenderDiagram: (_key: string, render: () => unknown) => render(),
}));
vi.mock('../../services/mermaid.js', () => ({ renderMermaidSvg }));
vi.mock('../../services/plantuml.js', () => ({ renderPlantUmlSvg: vi.fn() }));

// The CSV table as the renderer would make it, or a planted one.
const csvTable = vi.hoisted(() => ({ html: null as string | null }));
vi.mock('../../services/csv.js', async (importOriginal) => {
  const real = await importOriginal<typeof Csv>();
  return {
    csvToHtmlTable: (csv: string) => csvTable.html ?? real.csvToHtmlTable(csv),
  };
});

const { fileContentHandlers } = await import('./fileContent.js');

let app: FastifyInstance;

beforeEach(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jeeves-safety-'));
  renderMermaidSvg.mockReset();
  csvTable.html = null;
  app = testApp();
  app.addHook('preHandler', (request, _reply, done) => {
    request.accessMode = 'insider';
    done();
  });
  await app.register(catalogRoutes(fileContentHandlers));
  await app.ready();
});

afterEach(async () => {
  await app.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

const write = (name: string, content: string) => {
  fs.writeFileSync(path.join(tmpDir, name), content);
};

const get = async (url: string) =>
  (await app.inject({ url })).json<Record<string, unknown>>();

describe('fileContent content safety', () => {
  it('sends an SVG file sanitized as html, and its content as written', async () => {
    write('i.svg', PLANTED);
    expect(await get('/api/file/j/i.svg')).toMatchObject({
      type: 'svg',
      content: PLANTED,
      html: CLEAN,
    });
  });

  it('sends no html for a raw SVG', async () => {
    write('i.svg', PLANTED);
    const body = await get('/api/file/j/i.svg?raw=1');
    expect(body).toMatchObject({ type: 'svg', content: PLANTED });
    expect(body).not.toHaveProperty('html');
  });

  it("sanitizes a diagram's SVG, and keeps null for a failed render", async () => {
    write('d.mmd', 'graph');
    renderMermaidSvg.mockResolvedValueOnce(PLANTED).mockResolvedValueOnce(null);
    expect(await get('/api/file/j/d.mmd')).toMatchObject({ html: CLEAN });
    expect(await get('/api/file/j/d.mmd')).toMatchObject({ html: null });
  });

  it('sanitizes the CSV table', async () => {
    write('t.csv', 'a\n1');
    expect((await get('/api/file/j/t.csv')).html).toBe(
      '<table class="csv-table"><thead><tr><th>a</th></tr></thead><tbody><tr><td>1</td></tr></tbody></table>',
    );
    csvTable.html =
      '<table><tbody><tr><td onclick="alert(1)">x</td></tr></tbody></table>';
    expect((await get('/api/file/j/t.csv')).html).toBe(
      '<table><tbody><tr><td>x</td></tr></tbody></table>',
    );
  });
});
