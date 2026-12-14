// @vitest-environment node
/**
 * Trusted raw files (Decision 187): a file is trusted when its spelling and its browse path under every root that holds it (as read from disk) match a glob, case-insensitively and with or without a leading `/`; a file under no root never is; no root is read for a path that matches no glob.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import type { RootEntry } from '../util/platform.js';
import { isTrustedRawPath } from './rawTrust.js';

let dir: string;
let roots: RootEntry[];

/** A file system path under the temp folder. */
const at = (...rel: string[]) => path.join(dir, ...rel);

beforeAll(() => {
  dir = fs.realpathSync.native(
    fs.mkdtempSync(path.join(os.tmpdir(), 'jeeves-raw-trust-')),
  );
  fs.mkdirSync(at('apps', 'demo'), { recursive: true });
  fs.writeFileSync(at('apps', 'demo', 'index.html'), '');
  fs.writeFileSync(at('apps', 'outside.html'), '');
  fs.symlinkSync(at('apps', 'outside.html'), at('apps', 'demo', 'link.html'));
  roots = [{ id: 'r', label: 'r', fsPath: dir }];
});

afterAll(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

/** The file a request for `urlPath` under root `r` serves. */
function fileAt(urlPath: string) {
  const rel = urlPath.replace(/^\/?r\//i, '').split('/');
  const lexical = at(...rel);
  return { urlPath, real: fs.realpathSync.native(lexical) };
}

const trusted = (urlPath: string, globs: string[]) =>
  isTrustedRawPath(fileAt(urlPath), globs, () => roots);

describe('isTrustedRawPath', () => {
  it.each([
    ['/r/apps/demo/index.html', ['/r/apps/demo/**']],
    ['r/apps/demo/index.html', ['/r/apps/demo/**']],
    ['/r/apps/demo/index.html', ['r/apps/demo/**']],
    ['/r/apps/demo/index.html', ['/x/**', '/r/apps/*/index.html']],
  ])('trusts %s under %j', (urlPath, globs) => {
    expect(trusted(urlPath, globs)).toBe(true);
  });

  it('matches case-insensitively, as scopes do', () => {
    const file = {
      ...fileAt('/r/apps/demo/index.html'),
      urlPath: '/R/Apps/Demo/INDEX.html',
    };
    expect(isTrustedRawPath(file, ['/r/apps/demo/**'], () => roots)).toBe(true);
  });

  it.each([
    ['/r/apps/outside.html', ['/r/apps/demo/**']],
    ['/r/apps/demo/index.html', ['/r/apps/demo/*.js']],
  ])('does not trust %s under %j', (urlPath, globs) => {
    expect(trusted(urlPath, globs)).toBe(false);
  });

  it('does not trust a link out of the trusted folder', () => {
    expect(trusted('/r/apps/demo/link.html', ['/r/apps/demo/**'])).toBe(false);
    expect(trusted('/r/apps/demo/link.html', ['/r/apps/**'])).toBe(true);
  });

  it('decides on the real path it is given', () => {
    const file = fileAt('/r/apps/demo/index.html');
    const globs = ['/r/apps/demo/**'];
    expect(
      isTrustedRawPath(
        { ...file, real: at('apps', 'outside.html') },
        globs,
        () => roots,
      ),
    ).toBe(false);
  });

  it('never trusts a file under no root, even one whose path reads like a trusted browse path', () => {
    // The root's id is the temp folder's first segment, so the outside
    // file's own path spells a browse path under that root.
    const id = dir.split(path.sep).filter(Boolean)[0];
    const inner = at('root');
    fs.mkdirSync(path.join(inner, 'apps'), { recursive: true });
    fs.writeFileSync(at('evil.html'), '');
    fs.symlinkSync(at('evil.html'), path.join(inner, 'apps', 'link.html'));
    const lexical = path.join(inner, 'apps', 'link.html');
    const file = {
      urlPath: `/${id}/apps/link.html`,
      real: fs.realpathSync.native(lexical),
    };
    expect(
      isTrustedRawPath(file, [`/${id}/**`], () => [
        { id, label: id, fsPath: inner },
      ]),
    ).toBe(false);
  });

  it.each([
    ['no globs', []],
    ['a path outside them', ['/r/other/**']],
  ])('reads no root and trusts nothing with %s', (_, globs) => {
    const rootsOf = vi.fn(() => roots);
    expect(
      isTrustedRawPath(fileAt('/r/apps/demo/index.html'), globs, rootsOf),
    ).toBe(false);
    expect(rootsOf).not.toHaveBeenCalled();
  });

  it('needs every spelling of a file under overlapping roots', () => {
    const overlapping = [
      ...roots,
      { id: 'apps', label: 'apps', fsPath: at('apps') },
    ];
    const check = (globs: string[]) =>
      isTrustedRawPath(
        fileAt('/r/apps/demo/index.html'),
        globs,
        () => overlapping,
      );
    expect(check(['/r/apps/demo/**'])).toBe(false);
    expect(check(['/r/apps/demo/**', '/apps/demo/**'])).toBe(true);
  });
});
