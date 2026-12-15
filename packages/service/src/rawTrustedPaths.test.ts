/**
 * Trusted paths through the real app (Decision 187, #378): an active-type raw reply under a `raw.trustedPaths` glob drops `Content-Security-Policy: sandbox` and keeps `nosniff`, for a session, a machine key and a share link covering the folder; a sibling folder, a `..` spelling, a link out of the folder and the diagram routes stay sandboxed; with no `raw` block nothing changes.
 */

import fs from 'node:fs';
import path from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { getConfig, initConfig } from './config/index.js';
import { startWireApp, type WireApp } from './test/wire/wireApp.js';
import { EMBEDDED_HASH } from './test/wire/wireFixture.js';
import { linkFolder } from './testing/folderLink.js';
import { adminSession, MACHINE_KEY } from './testing/wireCalls.js';

let wire: WireApp;
let configPath: string;
let original: string;

/** Files written under the content root for these tests. */
const FILES: Record<string, string> = {
  'apps/demo/index.html': '<script type="module" src="app.js"></script>',
  'apps/demo/app.js': 'document.body.textContent = "ran";',
  'apps/demo/data.json': '{"a":1}',
  'apps/demo/inner/page.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>',
  'apps/demo-other/index.html': '<p>sibling</p>',
  'apps/outside.html': '<p>outside</p>',
  'apps/other/page.html': '<p>other</p>',
};

/** Write the config with `raw` set (or left out) and load it. */
function applyRaw(raw: object | undefined): void {
  const config = JSON.parse(original) as Record<string, unknown>;
  fs.writeFileSync(
    configPath,
    JSON.stringify(raw === undefined ? config : { ...config, raw }),
  );
  initConfig(configPath);
}

beforeAll(async () => {
  wire = await startWireApp();
  configPath = getConfig().configPath;
  original = fs.readFileSync(configPath, 'utf8');
  for (const [rel, text] of Object.entries(FILES)) {
    const file = path.join(wire.contentDir, ...rel.split('/'));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  }
  linkFolder(
    path.join(wire.contentDir, 'apps', 'other'),
    path.join(wire.contentDir, 'apps', 'demo', 'link'),
  );
  applyRaw({ trustedPaths: [`${wire.rootUrl}/apps/demo/**`] });
});

afterAll(async () => {
  await wire.close();
});

/** GET a raw file as a caller; `x-test-key` goes in the query. */
async function raw(rel: string, headers = adminSession(), query = '') {
  const { 'x-test-key': key, ...rest } = headers;
  const params = [query, key ? `k=${key}` : ''].filter(Boolean).join('&');
  return wire.app.inject({
    url: `/api/raw${wire.rootUrl}/${rel}${params ? `?${params}` : ''}`,
    headers: rest,
  });
}

/** The sandbox headers of a reply. */
const safety = (res: Awaited<ReturnType<typeof raw>>) => ({
  status: res.statusCode,
  nosniff: res.headers['x-content-type-options'],
  csp: res.headers['content-security-policy'],
});

const TRUSTED = { status: 200, nosniff: 'nosniff', csp: undefined };
const SANDBOXED = { status: 200, nosniff: 'nosniff', csp: 'sandbox' };

describe('raw.trustedPaths', () => {
  it.each([
    ['session', adminSession()],
    ['machine key', MACHINE_KEY],
  ])(
    'serves active content under the glob unsandboxed (%s)',
    async (_, who) => {
      expect(safety(await raw('apps/demo/index.html', who))).toEqual(TRUSTED);
      expect(safety(await raw('apps/demo/inner/page.svg', who))).toEqual(
        TRUSTED,
      );
    },
  );

  it('changes nothing else: other types, and download=1 still downloads', async () => {
    const js = await raw('apps/demo/app.js');
    expect(safety(js)).toEqual(TRUSTED);
    const download = await raw(
      'apps/demo/index.html',
      adminSession(),
      'download=1',
    );
    expect(safety(download)).toEqual(TRUSTED);
    expect(download.headers['content-disposition']).toMatch(/^attachment;/);
  });

  it('sandboxes a sibling folder and a file beside the glob', async () => {
    expect(safety(await raw('apps/demo-other/index.html'))).toEqual(SANDBOXED);
    expect(safety(await raw('apps/outside.html'))).toEqual(SANDBOXED);
  });

  it.each(['apps/demo/../outside.html', 'apps/demo/%2E%2E/outside.html'])(
    'gives the `..` spelling %s no trust',
    async (rel) => {
      // The URL is resolved before matching: it names the file outside.
      const res = await raw(rel);
      expect([res.body, safety(res)]).toEqual([
        FILES['apps/outside.html'],
        SANDBOXED,
      ]);
    },
  );

  it('gives a link out of the folder no trust', async () => {
    const res = await raw('apps/demo/link/page.html');
    expect([res.statusCode, res.body]).toEqual([
      200,
      FILES['apps/other/page.html'],
    ]);
    expect(safety(res)).toEqual(SANDBOXED);
  });

  it('serves it unsandboxed through a share link covering the folder', async () => {
    const share = await wire.app.inject({
      method: 'POST',
      url: '/api/share',
      headers: adminSession(),
      payload: { path: `${wire.rootUrl}/apps/demo` },
    });
    expect(share.statusCode).toBe(200);
    const query = new URL(
      share.json<{ url: string }>().url,
      'https://wire.test',
    ).search.slice(1);
    for (const rel of ['apps/demo/index.html', 'apps/demo/inner/page.svg']) {
      const res = await wire.app.inject({
        url: `/api/raw${wire.rootUrl}/${rel}?${query}`,
      });
      expect(safety(res)).toEqual(TRUSTED);
    }
    const sibling = await wire.app.inject({
      url: `/api/raw${wire.rootUrl}/apps/demo-other/index.html?${query}`,
    });
    expect(sibling.statusCode).not.toBe(200);
  });

  it('keeps the diagram SVG sandboxed under a glob that covers everything', async () => {
    applyRaw({ trustedPaths: ['/**'] });
    try {
      // Viewing the page registers its embedded diagram.
      const page = await wire.app.inject({
        url: `/api/file${wire.rootUrl}/embedded.md`,
        headers: adminSession(),
      });
      expect(page.statusCode).toBe(200);
      const res = await wire.app.inject({
        url: `/api/diagram/mermaid/${EMBEDDED_HASH}.svg`,
      });
      expect(safety(res)).toEqual(SANDBOXED);
    } finally {
      applyRaw({ trustedPaths: [`${wire.rootUrl}/apps/demo/**`] });
    }
  });

  it('sandboxes everything with no raw block, or an empty list', async () => {
    for (const config of [undefined, {}]) {
      applyRaw(config);
      expect(safety(await raw('apps/demo/index.html'))).toEqual(SANDBOXED);
    }
    applyRaw({ trustedPaths: [`${wire.rootUrl}/apps/demo/**`] });
  });
});
