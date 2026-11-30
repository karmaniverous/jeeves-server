/**
 * Scope checks on the resolved path (reviews of PR #330): the canonical browse paths follow links, collapse doubled separators, keep a not-yet-created tail, list every overlapping root, and refuse NTFS stream names; the resolved paths only add denials, so allow rules reach what they reached before.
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
  canonicalBrowsePaths,
  realPathOfNearest,
} from './resolvedScope.js';

const dir = fs.realpathSync.native(
  fs.mkdtempSync(path.join(os.tmpdir(), 'jeeves-resolved-')),
);
fs.mkdirSync(path.join(dir, 'secret'));
fs.mkdirSync(path.join(dir, 'shared'));
fs.mkdirSync(path.join(dir, 'elsewhere'));
fs.writeFileSync(path.join(dir, 'secret', 'key.json'), '{}');
fs.writeFileSync(path.join(dir, 'elsewhere', 'a.md'), '# a');
// A link to a denied folder, and a link inside an allowed folder.
fs.symlinkSync(path.join(dir, 'secret'), path.join(dir, 'open'), 'junction');
fs.symlinkSync(
  path.join(dir, 'elsewhere'),
  path.join(dir, 'shared', 'link'),
  'junction',
);
const roots = getRoots({ base: dir });
const rootsOf = () => roots;
const url = (...parts: string[]) =>
  rootUrlOf(path.join(dir, ...parts), roots) as string;

afterAll(() => {
  fs.rmSync(path.join(dir, 'open'), { force: true });
  fs.rmSync(path.join(dir, 'shared', 'link'), { force: true });
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('canonicalBrowsePaths', () => {
  it('follows a link to the real path, beside the spelling as written', () => {
    expect(canonicalBrowsePaths(`${url('open')}/key.json`, roots)).toEqual([
      url('open', 'key.json'),
      url('secret', 'key.json'),
    ]);
  });

  it('collapses doubled separators', () => {
    expect(canonicalBrowsePaths(`${url('secret')}//key.json`, roots)).toEqual([
      url('secret', 'key.json'),
    ]);
  });

  it('keeps a tail that does not exist yet, under the real folder', () => {
    expect(canonicalBrowsePaths(`${url('open')}/new/a.md`, roots)).toEqual([
      url('open', 'new', 'a.md'),
      url('secret', 'new', 'a.md'),
    ]);
  });

  it('collapses separators of a path under no root', () => {
    expect(canonicalBrowsePaths('//nowhere//a.md', [], 'linux')).toEqual([
      '/nowhere/a.md',
    ]);
  });

  it.skipIf(process.platform === 'win32')(
    // Configured roots exist only off Windows.
    'maps a root folder itself to its root',
    () => {
      expect(canonicalBrowsePaths('/base', roots)).toEqual(['/base']);
    },
  );

  it('refuses a Windows path naming an NTFS stream', () => {
    expect(canonicalBrowsePaths('/c/a/b.json::$DATA', [], 'win32')).toBeNull();
    expect(canonicalBrowsePaths('/c/a/b.json:x', [], 'win32')).toBeNull();
  });

  it.skipIf(process.platform === 'win32')(
    // Configured (overlapping) roots exist only off Windows.
    'lists the path under every root that holds it',
    () => {
      const overlapping = getRoots({
        top: dir,
        inner: path.join(dir, 'secret'),
      });
      expect(
        canonicalBrowsePaths('/inner/key.json', overlapping)?.sort(),
      ).toEqual(['/inner/key.json', '/top/secret/key.json']);
    },
  );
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

  it('admit everything with no scopes, without reading the roots', () => {
    const never = () => {
      throw new Error('roots read');
    };
    expect(canAccessResolved(`${url('open')}/key.json`, [], never)).toBe(true);
  });

  it('refuse a denied path under any spelling', () => {
    expect(canAccessResolved(url('secret', 'key.json'), fence, rootsOf)).toBe(
      false,
    );
    expect(canAccessResolved(`${url('open')}/key.json`, fence, rootsOf)).toBe(
      false,
    );
    expect(canNavigateResolved(url('open'), fence, rootsOf)).toBe(false);
  });

  it('honour an explicit deny on the resolved path, and an explicit allow over a named deny', () => {
    const explicit = scopes(['/**']);
    explicit.explicitDeny = [`${url('secret')}/**`];
    expect(
      canAccessResolved(`${url('open')}/key.json`, [explicit], rootsOf),
    ).toBe(false);
    const reopened = scopes(['/**'], [`${url('secret')}/**`]);
    reopened.explicitAllow = [`${url('secret')}/**`];
    expect(
      canAccessResolved(`${url('open')}/key.json`, [reopened], rootsOf),
    ).toBe(true);
  });

  it('keep a folder a named deny covers navigable when an explicit allow lies below it, as before', () => {
    const reopenedBelow = scopes([`${url()}/**`], [`${url('secret')}/**`]);
    reopenedBelow.explicitAllow = [`${url('secret')}/pub/**`];
    expect(canNavigateResolved(url('secret'), [reopenedBelow], rootsOf)).toBe(
      true,
    );
    expect(
      canAccessResolved(url('secret', 'key.json'), [reopenedBelow], rootsOf),
    ).toBe(false);
  });

  it('read deny rules as access for a file and as navigation for a folder, through a link', () => {
    const reopenedBelow = scopes([`${url()}/**`], [`${url('secret')}/**`]);
    reopenedBelow.explicitAllow = [`${url('secret')}/pub/**`];
    expect(canNavigateResolved(url('open'), [reopenedBelow], rootsOf)).toBe(
      true,
    );
    expect(canAccessResolved(url('open'), [reopenedBelow], rootsOf)).toBe(
      false,
    );
  });

  it('refuse navigating an explicitly denied folder, even with an explicit allow below it', () => {
    const explicit = scopes([`${url()}/**`]);
    explicit.explicitDeny = [`${url('secret')}/**`];
    explicit.explicitAllow = [`${url('secret')}/pub/**`];
    expect(canNavigateResolved(url('open'), [explicit], rootsOf)).toBe(false);
  });

  it('admit an allowed path', () => {
    expect(canAccessResolved(url('other.md'), fence, rootsOf)).toBe(true);
    expect(canNavigateResolved(url(), fence, rootsOf)).toBe(true);
  });

  it('keep what an allow rule reached through a link inside it, as before', () => {
    const sharedOnly = [scopes([`${url('shared')}/**`])];
    expect(
      canAccessResolved(`${url('shared', 'link')}/a.md`, sharedOnly, rootsOf),
    ).toBe(true);
    expect(
      canNavigateResolved(url('shared', 'link'), sharedOnly, rootsOf),
    ).toBe(true);
  });

  it('refuse a path the spelling already denies', () => {
    const denyAll = [scopes(['/nothing/**'])];
    expect(canAccessResolved(url('other.md'), denyAll, rootsOf)).toBe(false);
  });

  it.skipIf(process.platform === 'win32')(
    // Configured (overlapping) roots exist only off Windows.
    'keep an allow on the inner of two overlapping roots, and a deny under either',
    () => {
      const overlapping = getRoots({
        top: dir,
        inner: path.join(dir, 'secret'),
      });
      const inner = [scopes(['/inner/**'])];
      expect(
        canAccessResolved('/inner/key.json', inner, () => overlapping),
      ).toBe(true);
      // A deny under one root holds for the same file spelt under the other.
      const fenceInner = [scopes(['/**'], ['/inner/**'])];
      expect(
        canAccessResolved(
          '/top/secret/key.json',
          fenceInner,
          () => overlapping,
        ),
      ).toBe(false);
    },
  );
});

describe('a root whose configured folder is a link', () => {
  it.skipIf(process.platform === 'win32')(
    // Configured roots exist only off Windows.
    'keeps a deny written in browse spelling under a doubled separator and a link',
    () => {
      const rootLink = path.join(dir, 'root-link');
      fs.symlinkSync(dir, rootLink, 'dir');
      try {
        const linked = getRoots({ docs: rootLink });
        const denySecret = [scopes(['/docs/**'], ['/docs/secret/**'])];
        expect(
          canAccessResolved('/docs//secret/key.json', denySecret, () => linked),
        ).toBe(false);
        expect(
          canAccessResolved('/docs/open/key.json', denySecret, () => linked),
        ).toBe(false);
        expect(
          canAccessResolved('/docs/shared/x.md', denySecret, () => linked),
        ).toBe(true);
      } finally {
        fs.rmSync(rootLink, { force: true });
      }
    },
  );
});
