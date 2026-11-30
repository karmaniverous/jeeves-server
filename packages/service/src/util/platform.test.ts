/**
 * Tests for getDirSize, including the scope-aware file filter used by
 * directory archive export.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  breadcrumbParts,
  fsPathToUrl,
  getDirSize,
  getRoots,
  rootUrlOf,
  urlPathToFs,
} from './platform.js';

describe('getDirSize', () => {
  let tmpDir = '';

  const write = (rel: string, bytes: number) => {
    const p = path.join(tmpDir, rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, Buffer.alloc(bytes));
  };

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jeeves-size-'));
    write('a.txt', 10);
    write('sub/b.txt', 20);
    write('sub/deep/c.txt', 40);
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('sums all files recursively', () => {
    expect(getDirSize(tmpDir)).toBe(70);
  });

  it('counts only files the filter includes, by /-separated relative path', () => {
    const seen: string[] = [];
    const size = getDirSize(tmpDir, (rel) => {
      seen.push(rel);
      return !rel.startsWith('sub/deep/');
    });
    expect(size).toBe(30);
    expect(seen.sort()).toEqual(['a.txt', 'sub/b.txt', 'sub/deep/c.txt']);
  });

  it('returns 0 for an unreadable directory', () => {
    expect(getDirSize(path.join(tmpDir, 'missing'))).toBe(0);
  });
});

describe('URL and filesystem paths are inverses on every root (#293)', () => {
  const linuxDefault = getRoots(undefined, 'linux');
  const linuxCustom = getRoots(
    { docs: '/srv/docs', logs: '/var/log/' },
    'linux',
  );

  it.each([
    [
      'the default root',
      linuxDefault,
      '/home/me/doc.md',
      '/root/home/me/doc.md',
    ],
    ['the default root itself', linuxDefault, '/', '/root/'],
    ['a configured root', linuxCustom, '/srv/docs/a/b.md', '/docs/a/b.md'],
    ['a configured root itself', linuxCustom, '/srv/docs', '/docs'],
    [
      'a root with a trailing slash',
      linuxCustom,
      '/var/log/x.log',
      '/logs/x.log',
    ],
  ])('maps a path under %s both ways on Linux', (_name, roots, fsPath, url) => {
    expect(fsPathToUrl(fsPath, roots, 'linux')).toBe(url);
    expect(rootUrlOf(fsPath, roots, 'linux')).toBe(url);
    const back = urlPathToFs(url, roots, 'linux');
    expect(back?.replace(/(.)\/$/, '$1')).toBe(fsPath);
  });

  it('round-trips breadcrumbs on the default Linux root', () => {
    const crumbs = breadcrumbParts('/home/me/doc.md', linuxDefault, 'linux');
    expect(crumbs.map((c) => c.path)).toEqual([
      'root',
      'root/home',
      'root/home/me',
      'root/home/me/doc.md',
    ]);
    for (const { path: url } of crumbs)
      expect(urlPathToFs(url, linuxDefault, 'linux')).not.toBeNull();
  });

  it('maps nothing outside the roots on Linux', () => {
    expect(rootUrlOf('/etc/passwd', linuxCustom, 'linux')).toBeNull();
    expect(rootUrlOf('/srv/docsx/a', linuxCustom, 'linux')).toBeNull();
    expect(fsPathToUrl('/etc/passwd', linuxCustom, 'linux')).toBe(
      '/etc/passwd',
    );
    expect(urlPathToFs('/home/me/doc.md', linuxDefault, 'linux')).toBeNull();
  });

  it('maps drive paths both ways on Windows', () => {
    const roots = [{ id: 'j', label: 'J:', fsPath: 'J:\\' }];
    expect(fsPathToUrl('J:\\a\\b.md', roots, 'win32')).toBe('/j/a/b.md');
    expect(urlPathToFs('/j/a/b.md', roots, 'win32')).toBe('J:\\a\\b.md');
    expect(rootUrlOf('relative\\x', roots, 'win32')).toBeNull();
  });

  it('defaults Linux roots to / under the id root', () => {
    expect(linuxDefault).toEqual([{ id: 'root', label: '/', fsPath: '/' }]);
    expect(linuxCustom[0]).toEqual({
      id: 'docs',
      label: '/srv/docs',
      fsPath: '/srv/docs/',
    });
  });
});
