// @vitest-environment node
/**
 * Trusted raw files (Decision 187): a file is trusted when its spelling and its browse path under every root that holds it (as read from disk) match a glob, case-insensitively and with or without a leading `/`; a file under no root never is; no root is read for a path that matches no glob.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { linkFolder } from '../testing/folderLink.js';
import type { RootEntry } from '../util/platform.js';
import { rawTarget, type RawTargetOptions } from './rawTrust.js';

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
  fs.mkdirSync(at('apps', 'other'));
  fs.writeFileSync(at('apps', 'other', 'page.html'), '');
  linkFolder(at('apps', 'other'), at('apps', 'demo', 'link'));
  roots = [{ id: 'r', label: 'r', fsPath: dir }];
});

afterAll(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

/** The lexical file system path of a browse path under root `r`. */
const fsOf = (urlPath: string) =>
  at(...urlPath.replace(/^\/?r\//i, '').split('/'));

/** Whether a request for `urlPath` is trusted. */
const isTrusted = (
  urlPath: string,
  globs: string[],
  options: Partial<RawTargetOptions> = {},
) =>
  rawTarget(urlPath, fsOf(urlPath), {
    trustedPaths: globs,
    rootsOf: () => roots,
    ...options,
  }).trusted;

const trusted = (urlPath: string, globs: string[]) => isTrusted(urlPath, globs);

describe('rawTarget', () => {
  it.each([
    ['/r/apps/demo/index.html', ['/r/apps/demo/**']],
    ['r/apps/demo/index.html', ['/r/apps/demo/**']],
    ['/r/apps/demo/index.html', ['r/apps/demo/**']],
    ['/r/apps/demo/index.html', ['/x/**', '/r/apps/*/index.html']],
  ])('trusts %s under %j', (urlPath, globs) => {
    expect(trusted(urlPath, globs)).toBe(true);
  });

  it('matches case-insensitively, as scopes do', () => {
    const target = rawTarget(
      '/R/Apps/Demo/INDEX.html',
      fsOf('/r/apps/demo/index.html'),
      { trustedPaths: ['/r/apps/demo/**'], rootsOf: () => roots },
    );
    expect(target.trusted).toBe(true);
  });

  it.each([
    ['/r/apps/outside.html', ['/r/apps/demo/**']],
    ['/r/apps/demo/index.html', ['/r/apps/demo/*.js']],
  ])('does not trust %s under %j', (urlPath, globs) => {
    expect(trusted(urlPath, globs)).toBe(false);
  });

  it('does not trust a link out of the trusted folder', () => {
    expect(trusted('/r/apps/demo/link/page.html', ['/r/apps/demo/**'])).toBe(
      false,
    );
    expect(trusted('/r/apps/demo/link/page.html', ['/r/apps/**'])).toBe(true);
  });

  it('reads and decides on the real path', () => {
    const target = rawTarget(
      '/r/apps/demo/link/page.html',
      fsOf('/r/apps/demo/link/page.html'),
      { trustedPaths: ['/r/apps/**'], rootsOf: () => roots },
    );
    expect(target).toEqual({
      path: at('apps', 'other', 'page.html'),
      trusted: true,
    });
    const swapped = isTrusted('/r/apps/demo/index.html', ['/r/apps/demo/**'], {
      realpath: () => at('apps', 'outside.html'),
    });
    expect(swapped).toBe(false);
  });

  it('serves the lexical path, untrusted, when the real path cannot be resolved', () => {
    const target = rawTarget(
      '/r/apps/demo/index.html',
      fsOf('/r/apps/demo/index.html'),
      {
        trustedPaths: ['/r/apps/demo/**'],
        rootsOf: () => roots,
        realpath: () => {
          throw new Error('EIO');
        },
      },
    );
    expect(target).toEqual({
      path: fsOf('/r/apps/demo/index.html'),
      trusted: false,
    });
  });

  it('never trusts a Windows stream path', () => {
    const drive = [{ id: 'c', label: 'C:', fsPath: 'C:\\' }];
    const options = {
      rootsOf: () => drive,
      platform: 'win32' as const,
      trustedPaths: ['/c/apps/demo/**'],
    };
    expect(
      rawTarget('/c/apps/demo/x.html', 'C:\\apps\\demo\\x.html', {
        ...options,
        realpath: (p) => p,
      }).trusted,
    ).toBe(true);
    expect(
      rawTarget(
        '/c/apps/demo/x.txt:evil.html',
        'C:\\apps\\demo\\x.txt:evil.html',
        {
          ...options,
          realpath: (p) => p,
        },
      ).trusted,
    ).toBe(false);
  });

  it('never trusts a file under no root, even one whose path reads like a trusted browse path', () => {
    // The root's id is the temp folder's first segment, so the outside
    // file's own path spells a browse path under that root.
    const id = dir.split(path.sep).filter(Boolean)[0];
    const inner = at('root');
    fs.mkdirSync(path.join(inner, 'apps'), { recursive: true });
    fs.mkdirSync(at('evil'));
    fs.writeFileSync(at('evil', 'page.html'), '');
    linkFolder(at('evil'), path.join(inner, 'apps', 'link'));
    const lexical = path.join(inner, 'apps', 'link', 'page.html');
    expect(
      rawTarget(`/${id}/apps/link/page.html`, lexical, {
        trustedPaths: [`/${id}/**`],
        rootsOf: () => [{ id, label: id, fsPath: inner }],
      }).trusted,
    ).toBe(false);
  });

  it.each([
    ['no globs', []],
    ['a path outside them', ['/r/other/**']],
  ])('touches no file and trusts nothing with %s', (_, globs) => {
    const rootsOf = vi.fn(() => roots);
    const realpath = vi.fn((p: string) => p);
    expect(
      rawTarget('/r/apps/demo/index.html', fsOf('/r/apps/demo/index.html'), {
        trustedPaths: globs,
        rootsOf,
        realpath,
      }),
    ).toEqual({ path: fsOf('/r/apps/demo/index.html'), trusted: false });
    expect(rootsOf).not.toHaveBeenCalled();
    expect(realpath).not.toHaveBeenCalled();
  });

  it('needs every spelling of a file under overlapping roots', () => {
    const overlapping = [
      ...roots,
      { id: 'apps', label: 'apps', fsPath: at('apps') },
    ];
    const check = (globs: string[]) =>
      isTrusted('/r/apps/demo/index.html', globs, {
        rootsOf: () => overlapping,
      });
    expect(check(['/r/apps/demo/**'])).toBe(false);
    expect(check(['/r/apps/demo/**', '/apps/demo/**'])).toBe(true);
  });
});
