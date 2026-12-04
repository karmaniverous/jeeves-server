/**
 * The HTML a PDF or DOCX export renders is sanitized (Decision 54; T30,
 * #351 finding 17): the export's Chrome opens the document's page on the
 * loopback with the server's `_internal` key (`buildRenderUrl`), and that
 * page reads the document through `GET /api/file/*` with the same key and
 * `render_diagrams=1`. That reply carries no script, event handler or
 * `javascript:` link from the document, while its own Markdown renders.
 */

import fs from 'node:fs';
import path from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { getConfig } from './config/index.js';
import { buildRenderUrl } from './routes/api/export.js';
import { startWireApp, type WireApp } from './test/wire/wireApp.js';

let wire: WireApp;

beforeAll(async () => {
  wire = await startWireApp();
  fs.writeFileSync(
    path.join(wire.contentDir, 'planted.md'),
    [
      '# Planted',
      '',
      '<script>window.leak = 1</script>',
      '<img src="x.png" onerror="alert(1)">',
      '<a href="javascript:alert(1)">click</a>',
      '',
      '- [ ] a task',
      '',
    ].join('\n'),
  );
});

afterAll(async () => {
  await wire.close();
});

describe('an export render', () => {
  it('reads the document sanitized, as the export page does', async () => {
    const key = getConfig().internalInsiderKey;
    expect(key).toBeTruthy();
    const page = new URL(
      buildRenderUrl(
        '127.0.0.1',
        1934,
        `${wire.rootUrl.slice(1)}/planted.md`,
        String(key),
      ),
    );
    const res = await wire.app.inject({
      method: 'GET',
      url: `${page.pathname.replace(/^\/browse/, '/api/file')}${page.search}`,
    });
    expect(res.statusCode).toBe(200);
    const { html } = res.json<{ html: string }>();
    expect(html).toContain('Planted');
    expect(html).toContain('task-list-item-checkbox');
    expect(html).not.toContain('<script');
    expect(html).not.toContain('onerror');
    expect(html).not.toMatch(/href="javascript:/i);
  });
});
