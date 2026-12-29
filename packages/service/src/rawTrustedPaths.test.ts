import fs from 'node:fs';
import path from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { getConfig, initConfig } from './config/index.js';
import { startWireApp, type WireApp } from './test/wire/wireApp.js';
import { linkFolder } from './testing/folderLink.js';
import { adminSession } from './testing/wireCalls.js';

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

const SANDBOXED = { status: 200, nosniff: 'nosniff', csp: 'sandbox' };

describe('raw.trustedPaths', () => {
  it(
    'sandboxes everything with no raw block, or an empty list',
    {
      meta: {
        harm: 'access',
        catches:
          "Scripts in any file run with the visitor's rights although no folder is trusted.",
      },
    },
    async () => {
      for (const config of [undefined, {}]) {
        applyRaw(config);
        expect(safety(await raw('apps/demo/index.html'))).toEqual(SANDBOXED);
      }
      applyRaw({ trustedPaths: [`${wire.rootUrl}/apps/demo/**`] });
    },
  );
});
