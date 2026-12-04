/**
 * Tests of path keys: one key for every spelling of a path, and the keys
 * of the folders above it.
 */

import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { ancestorKeys, pathKey } from './pathKey.js';

const root = path.resolve('/keys-test');

describe('pathKey', () => {
  it('gives every spelling of a path one key', () => {
    const key = pathKey(path.join(root, 'docs', 'a.md'));
    // Joined by hand: `path.join` would normalise it.
    const spelled = [root, 'docs', 'sub', '..', '.', 'a.md'].join(path.sep);
    expect(pathKey(spelled)).toBe(key);
    expect(pathKey(path.join(root, 'docs') + path.sep)).toBe(
      pathKey(path.join(root, 'docs')),
    );
    expect(path.isAbsolute(pathKey('relative.md'))).toBe(true);
  });

  it.each([
    ['win32', true],
    ['linux', false],
    ['darwin', false],
  ])('on %s, two cases share a key: %s', (platform, shared) => {
    const actual = process.platform;
    Object.defineProperty(process, 'platform', { value: platform });
    try {
      const upper = pathKey(path.join(root, 'Docs', 'A.md'));
      const lower = pathKey(path.join(root, 'docs', 'a.md'));
      expect(upper === lower).toBe(shared);
    } finally {
      Object.defineProperty(process, 'platform', { value: actual });
    }
  });
});

describe('pathKey of trailing dots and spaces (#351 finding 12)', () => {
  /** Keys of two spellings on a platform. */
  const keysOn = (platform: string, a: string[], b: string[]) => {
    const actual = process.platform;
    Object.defineProperty(process, 'platform', { value: platform });
    try {
      return [pathKey(path.join(root, ...a)), pathKey(path.join(root, ...b))];
    } finally {
      Object.defineProperty(process, 'platform', { value: actual });
    }
  };

  it.each([
    [['a.md.'], ['a.md']],
    [['a.md . '], ['a.md']],
    [
      ['Dir. ', 'A.MD..'],
      ['dir', 'a.md'],
    ],
  ])('on Windows, %j shares the key of %j', (a, b) => {
    const [x, y] = keysOn('win32', a, b);
    expect(x).toBe(y);
  });

  it('keeps a segment of nothing but dots and spaces, and folds nothing elsewhere', () => {
    const [dots] = keysOn('win32', ['...'], ['x']);
    expect(dots.endsWith('...')).toBe(true);
    const [x, y] = keysOn('linux', ['a.md.'], ['a.md']);
    expect(x).not.toBe(y);
  });
});

describe('ancestorKeys', () => {
  it('lists every folder above, the root first', () => {
    const key = pathKey(path.join(root, 'docs', 'sub', 'a.md'));
    const base = pathKey(root);
    const top = pathKey(path.parse(root).root);
    const ancestors = ancestorKeys(key);
    expect(ancestors[0]).toBe(top);
    expect(ancestors.slice(-3)).toEqual([
      base,
      pathKey(path.join(root, 'docs')),
      pathKey(path.join(root, 'docs', 'sub')),
    ]);
    expect(new Set(ancestors).size).toBe(ancestors.length);
  });

  it('lists nothing above a root', () => {
    expect(ancestorKeys(pathKey(path.parse(root).root))).toEqual([]);
  });
});
