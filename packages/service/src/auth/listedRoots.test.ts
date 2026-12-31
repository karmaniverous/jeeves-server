import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { normalizeScopes } from '../config/resolveScopes.js';
import type { RootEntry } from '../util/platform.js';
import { listedRoots } from './listedRoots.js';
import { canAccessResolved, scopedEntryFilter } from './resolvedScope.js';
import { scopesAt } from './scopeLevels.js';

let dir: string;
const root = (id: string, folder: string): RootEntry => ({
  id,
  label: id,
  fsPath: `${path.join(dir, folder)}/`,
});

beforeAll(() => {
  dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'roots-')));
  for (const folder of ['app/site/docs', 'data'])
    fs.mkdirSync(path.join(dir, folder), { recursive: true });
  if (process.platform !== 'win32')
    fs.symlinkSync(path.join(dir, 'data'), path.join(dir, 'app/data'));
  if (process.platform !== 'win32')
    fs.symlinkSync('/', path.join(dir, 'app/up'));
});
afterAll(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

// On Windows the roots are the drives, which hold no other root.
describe.skipIf(process.platform === 'win32')('nested roots', () => {
  it.each([
    ['a folder on the way to it is denied', 'app/site/docs', ['/app/site']],
    ['its folder is a link', 'app/data', []],
  ])(
    'keeps a root listed that nobody finds in the outer one: %s',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'A root disappears from the list, and no folder that opens leads to its files.',
      },
    },
    (_why, folder, deny) => {
      const roots = [root('app', 'app'), root('inner', folder)];
      const scopes = scopesAt(
        normalizeScopes({ allow: ['/**'], deny }),
        'read',
      );
      expect(listedRoots(roots, scopes)).toEqual(roots);
    },
  );

  it(
    'takes no address that names another file',
    {
      meta: {
        harm: 'access',
        catches:
          'A root whose id holds a slash opens its files to someone who may only see the root its id begins with.',
      },
    },
    () => {
      const roots = [root('a', 'a'), root('a/b', 'private'), root('c', '.')];
      const scopes = scopesAt(normalizeScopes(['/a/**']), 'read');
      expect(canAccessResolved('/c/private/f.md', scopes, () => roots)).toBe(
        false,
      );
    },
  );

  it(
    'applies a deny below the top of a root at `/`',
    {
      meta: {
        harm: 'access',
        catches:
          'A deny is not applied below a folder whose address ends in a slash.',
      },
    },
    () => {
      const roots = [
        root('app', 'app'),
        { id: 'all', label: 'all', fsPath: '/' },
      ];
      const scopes = scopesAt(
        normalizeScopes({ allow: ['/app/**'], deny: [`/all${dir}/data/**`] }),
        'read',
      );
      const include = scopedEntryFilter('/app/up', scopes, roots);
      expect(include(`${dir.slice(1)}/data/f.md`, false)).toBe(false);
    },
  );
});
