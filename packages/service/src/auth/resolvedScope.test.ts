/**
 * Scope checks on the resolved path (review of PR #330): the canonical browse path follows links, collapses doubled separators, keeps a not-yet-created tail, refuses NTFS stream names; a scope list must allow both spellings.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';

import { scopes } from '../testing/authFixture.js';
import { getRoots, rootUrlOf } from '../util/platform.js';
import {
  canAccessResolved,
  canNavigateResolved,
  canonicalBrowsePath,
  realPathOfNearest,
} from './resolvedScope.js';

const dir = fs.realpathSync.native(
  fs.mkdtempSync(path.join(os.tmpdir(), 'jeeves-resolved-')),
);
fs.mkdirSync(path.join(dir, 'secret'));
fs.writeFileSync(path.join(dir, 'secret', 'key.json'), '{}');
fs.symlinkSync(path.join(dir, 'secret'), path.join(dir, 'open'), 'junction');
const roots = getRoots({ base: dir });
const url = (...parts: string[]) =>
  rootUrlOf(path.join(dir, ...parts), roots) as string;

afterAll(() => {
  fs.rmSync(path.join(dir, 'open'), { force: true });
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('canonicalBrowsePath', () => {
  it('follows a link to the real path', () => {
    expect(canonicalBrowsePath(`${url('open')}/key.json`, roots)).toBe(
      url('secret', 'key.json'),
    );
  });

  it('collapses doubled separators', () => {
    expect(canonicalBrowsePath(`${url('secret')}//key.json`, roots)).toBe(
      url('secret', 'key.json'),
    );
  });

  it('keeps a tail that does not exist yet, under the real folder', () => {
    expect(canonicalBrowsePath(`${url('open')}/new/a.md`, roots)).toBe(
      url('secret', 'new', 'a.md'),
    );
  });

  it('collapses separators of a path under no root', () => {
    expect(canonicalBrowsePath('//nowhere//a.md', [], 'linux')).toBe(
      '/nowhere/a.md',
    );
  });

  it('refuses a Windows path naming an NTFS stream', () => {
    expect(canonicalBrowsePath('/c/a/b.json::$DATA', [], 'win32')).toBeNull();
    expect(canonicalBrowsePath('/c/a/b.json:x', [], 'win32')).toBeNull();
  });
});

describe('realPathOfNearest', () => {
  it.skipIf(process.platform !== 'win32')(
    // Only Windows has roots (drives) that may not exist.
    'keeps a path on a drive that does not exist as it is',
    (context) => {
      const free = 'ZYXWVUTSRQ'
        .split('')
        .find((d) => !fs.existsSync(`${d}:\\`));
      // Skipped explicitly when every candidate drive letter is mapped.
      context.skip(free === undefined, 'no unmapped drive letter');
      const missing = `${free as string}:\\a\\b.md`;
      expect(realPathOfNearest(missing)).toBe(missing);
    },
  );

  it('stops at the file system root', () => {
    const root = path.parse(dir).root;
    expect(realPathOfNearest(path.join(root, 'no-such-dir-jeeves', 'x'))).toBe(
      path.join(realPathOfNearest(root), 'no-such-dir-jeeves', 'x'),
    );
  });
});

describe('canAccessResolved and canNavigateResolved', () => {
  const fence = [scopes(['/**'], [`${url('secret')}/**`])];

  it('admit everything with no scopes', () => {
    expect(canAccessResolved(`${url('open')}/key.json`, [], roots)).toBe(true);
  });

  it('refuse a denied path under any spelling', () => {
    expect(canAccessResolved(url('secret', 'key.json'), fence, roots)).toBe(
      false,
    );
    expect(canAccessResolved(`${url('open')}/key.json`, fence, roots)).toBe(
      false,
    );
    expect(canNavigateResolved(url('open'), fence, roots)).toBe(false);
  });

  it('admit an allowed path', () => {
    expect(canAccessResolved(url('other.md'), fence, roots)).toBe(true);
    expect(canNavigateResolved(url(), fence, roots)).toBe(true);
  });

  it('refuse a path the spelling already denies, without resolving it', () => {
    const denyAll = [scopes(['/nothing/**'])];
    expect(canAccessResolved(url('other.md'), denyAll, roots)).toBe(false);
  });
});
