// @vitest-environment node
/**
 * Trusted raw paths (Decision 187): a path is trusted when its spelling and every path it resolves to match a glob, case-insensitively and with or without a leading `/`; no root is read for a path that matches no glob.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import type { RootEntry } from '../util/platform.js';
import { isTrustedRawPath } from './rawTrust.js';

let dir: string;
let roots: RootEntry[];

beforeAll(() => {
  dir = fs.realpathSync.native(
    fs.mkdtempSync(path.join(os.tmpdir(), 'jeeves-raw-trust-')),
  );
  fs.mkdirSync(path.join(dir, 'apps', 'demo'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'apps', 'demo', 'index.html'), '');
  fs.writeFileSync(path.join(dir, 'apps', 'outside.html'), '');
  fs.symlinkSync(
    path.join(dir, 'apps', 'outside.html'),
    path.join(dir, 'apps', 'demo', 'link.html'),
  );
  roots = [{ id: 'r', label: 'r', fsPath: dir }];
});

afterAll(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

const trusted = (urlPath: string, globs: string[]) =>
  isTrustedRawPath(urlPath, globs, () => roots);

describe('isTrustedRawPath', () => {
  it.each([
    ['/r/apps/demo/index.html', ['/r/apps/demo/**']],
    ['r/apps/demo/index.html', ['/r/apps/demo/**']],
    ['/r/apps/demo/index.html', ['r/apps/demo/**']],
    ['/R/Apps/Demo/INDEX.html', ['/r/apps/demo/**']],
    ['/r/apps/demo/index.html', ['/x/**', '/r/apps/*/index.html']],
  ])('trusts %s under %j', (urlPath, globs) => {
    expect(trusted(urlPath, globs)).toBe(true);
  });

  it.each([
    ['/r/apps/demo-other/index.html', ['/r/apps/demo/**']],
    ['/r/apps/outside.html', ['/r/apps/demo/**']],
    ['/r/apps/demo/index.html', ['/r/apps/demo/*.js']],
  ])('does not trust %s under %j', (urlPath, globs) => {
    expect(trusted(urlPath, globs)).toBe(false);
  });

  it('does not trust a link out of the trusted folder', () => {
    expect(trusted('/r/apps/demo/link.html', ['/r/apps/demo/**'])).toBe(false);
    expect(trusted('/r/apps/demo/link.html', ['/r/apps/**'])).toBe(true);
  });

  it.each([
    ['no globs', []],
    ['a path outside them', ['/r/other/**']],
  ])('reads no root and trusts nothing with %s', (_, globs) => {
    const rootsOf = vi.fn(() => roots);
    expect(isTrustedRawPath('/r/apps/demo/index.html', globs, rootsOf)).toBe(
      false,
    );
    expect(rootsOf).not.toHaveBeenCalled();
  });

  it('needs every spelling of a file under overlapping roots', () => {
    const overlapping = [
      ...roots,
      { id: 'apps', label: 'apps', fsPath: path.join(dir, 'apps') },
    ];
    const check = (globs: string[]) =>
      isTrustedRawPath('/r/apps/demo/index.html', globs, () => overlapping);
    expect(check(['/r/apps/demo/**'])).toBe(false);
    expect(check(['/r/apps/demo/**', '/apps/demo/**'])).toBe(true);
  });
});
