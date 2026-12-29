/**
 * Tests that each package's release checks every workspace package in its
 * `dependencies`, run with `node --test`. The Claude plugin package is an
 * optional peer of the service, so no release needs it.
 *
 * `repo-tools check-siblings` stops a release whose declared range excludes
 * the version in the workspace. It stops one whose range is missing only for
 * the packages that `siblings` in `.release-it.ts` names.
 *
 * Harm: `broken-upgrade`. Bug it catches: a package's `.release-it.ts` leaves
 * out one it depends on, so a release goes out that needs a version nobody
 * can install. (`node:test` has no `meta` to say so in.)
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import { describe, it } from 'node:test';
import { URL } from 'node:url';

const folder = new URL('../packages/', import.meta.url);
const packages = fs
  .readdirSync(folder)
  .filter((name) => fs.existsSync(new URL(`${name}/package.json`, folder)));

describe('.release-it.ts', () => {
  for (const name of packages)
    it(`${name} requires its workspace dependencies`, async () => {
      const root = new URL(`${name}/`, folder);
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
