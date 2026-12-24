/**
 * What the SDK ships and pulls in: runtime dependencies are exactly jeeves (the range every package uses) and server-core, sources import only the two browser-safe entry points, and a release checks its range for core.
 */

import { readdirSync, readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import releaseConfig from '../.release-it.js';

interface Pkg {
  name: string;
  version: string;
  engines: { node: string };
  dependencies: Record<string, string>;
  files: string[];
  publishConfig: { access: string };
}

const read = (path: string) =>
  readFileSync(new URL(path, import.meta.url), 'utf8');
const pkg = JSON.parse(read('../package.json')) as Pkg;
const core = JSON.parse(read('../../core/package.json')) as Pkg;

const sources = readdirSync(new URL('.', import.meta.url)).filter(
  (f) => f.endsWith('.ts') && !f.endsWith('.test.ts'),
);
const imports = sources.flatMap((f) =>
  [...read(`./${f}`).matchAll(/from '([^'.][^']*)'/g)].map((m) => m[1]),
);

describe('packaging', () => {
  it('depends on jeeves (as core does) and server-core only', () => {
    expect(Object.keys(pkg.dependencies).sort()).toEqual([
      '@karmaniverous/jeeves',
      '@karmaniverous/jeeves-server-core',
    ]);
    expect(pkg.dependencies['@karmaniverous/jeeves']).toBe(
      core.dependencies['@karmaniverous/jeeves'],
    );
  });

  it('imports only the browser-safe catalog entry points', () => {
    expect(new Set(imports)).toEqual(
      new Set([
        '@karmaniverous/jeeves/catalog',
        '@karmaniverous/jeeves-server-core/catalog',
      ]),
    );
  });

  it('ships dist only, publicly, for Node 24.22.2 or later', () => {
    expect(pkg.files).toEqual(['dist']);
    expect(pkg.publishConfig.access).toBe('public');
    expect(pkg.engines.node).toBe(core.engines.node);
  });

  it('releases as sdk/<version>, and only when it accepts the core in the repo', async () => {
    const { git, hooks } = await releaseConfig;
    expect(git).toMatchObject({ tagName: 'sdk/${version}' });
    expect((hooks?.['after:init'] as string[])[0]).toBe(
      'npx --no repo-tools check-siblings --requires "@karmaniverous/jeeves-server-core"',
    );
  });
});
