/**
 * Tests that each package's release checks every workspace package it
 * imports at runtime, run with `node --test`.
 *
 * `repo-tools check-siblings` stops a release whose declared range excludes
 * the version in the workspace. It stops one whose range is missing only for
 * the packages that `siblings` in `.release-it.ts` names.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import { describe, it } from 'node:test';
import { URL } from 'node:url';

const packages = ['claude', 'core', 'mcp', 'openclaw', 'sdk', 'service'];

describe('.release-it.ts', () => {
  for (const name of packages)
    it(`${name} requires its runtime workspace packages`, async () => {
      const root = new URL(`../packages/${name}/`, import.meta.url);
      const manifest = JSON.parse(
        fs.readFileSync(new URL('package.json', root), 'utf8'),
      );
      const siblings = Object.keys(manifest.dependencies ?? {})
        .filter((dep) => dep.startsWith('@karmaniverous/jeeves-server-'))
        .sort();
      const { default: config } = await import(new URL('.release-it.ts', root));
      const { hooks } = await config;
      const [check] = hooks['after:init'];
      assert.match(check, /repo-tools check-siblings/u);
      assert.deepEqual(
        [...check.matchAll(/"([^"]+)"/gu)].map(([, dep]) => dep).sort(),
        siblings,
      );
    });
});
