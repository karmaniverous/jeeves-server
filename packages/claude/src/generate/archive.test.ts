import { unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';

import {
  checkUploadLimits,
  MAX_UPLOAD_BYTES,
  MAX_UPLOAD_FILES,
  pluginVersion,
  treeHash,
  zipTree,
} from './archive.js';
import { utf8 } from './tree.js';

const tree = { 'b.txt': utf8('b'), 'a/x.md': utf8('x'), 'A.md': utf8('A') };

describe('zipTree', () => {
  it('holds every file, in byte order', () => {
    const unzipped = unzipSync(zipTree(tree));
    expect(Object.keys(unzipped)).toEqual(['A.md', 'a/x.md', 'b.txt']);
    expect(unzipped['a/x.md']).toEqual(utf8('x'));
  });

  it('is the same bytes whatever the insertion order', () => {
    const reversed = Object.fromEntries(Object.entries(tree).reverse());
    expect(zipTree(reversed)).toEqual(zipTree(tree));
  });

  it('is the same bytes in every time zone', () => {
    const zone = process.env.TZ;
    const zipIn = (tz: string): Uint8Array => {
      process.env.TZ = tz;
      return zipTree(tree);
    };
    try {
      const utc = zipIn('UTC');
      expect(zipIn('America/New_York')).toEqual(utc);
      expect(zipIn('Asia/Kolkata')).toEqual(utc);
    } finally {
      if (zone === undefined) delete process.env.TZ;
      else process.env.TZ = zone;
    }
  });

  it('fixes each entry to 1980-01-01 and -rw-r--r-- on Unix', () => {
    const zip = zipTree({ 'a.txt': utf8('a') });
    const view = new DataView(zip.buffer, zip.byteOffset);
    const central = zip.findIndex(
      (_, i) => view.getUint32(i, true) === 0x02014b50,
    );
    expect(view.getUint8(central + 5)).toBe(3); // made by Unix
    expect(view.getUint16(central + 12, true)).toBe(0); // time 00:00:00
    expect(view.getUint16(central + 14, true)).toBe((0 << 9) | (1 << 5) | 1);
    expect(view.getUint32(central + 38, true) >>> 16).toBe(0o100644);
  });
});

describe('treeHash', () => {
  it('tells apart trees that join to the same text', () => {
    expect(treeHash({ ab: utf8('c') })).not.toBe(treeHash({ a: utf8('bc') }));
  });

  it('changes with a path or a content', () => {
    const base = treeHash(tree);
    expect(treeHash({ ...tree, 'b.txt': utf8('B') })).not.toBe(base);
    expect(treeHash({ ...tree, 'c.txt': utf8('') })).not.toBe(base);
  });
});

describe('pluginVersion', () => {
  it.each([
    ['0.1.0', /^0\.1\.0\+[0-9a-f]{8}$/],
    ['0.1.0-rc.1', /^0\.1\.0-rc\.1\+[0-9a-f]{8}$/],
    ['0.1.0+old', /^0\.1\.0\+[0-9a-f]{8}$/],
  ])('%s gets the tree hash as build metadata', (version, expected) => {
    expect(pluginVersion(version, tree)).toMatch(expected);
  });
});

describe('checkUploadLimits', () => {
  it('takes a plugin at the limits', () => {
    expect(() => {
      checkUploadLimits('jeeves-x', MAX_UPLOAD_FILES, MAX_UPLOAD_BYTES);
    }).not.toThrow();
  });

  it.each([
    [MAX_UPLOAD_FILES + 1, 1],
    [1, MAX_UPLOAD_BYTES + 1],
  ])('refuses %i files, %i bytes', (files, bytes) => {
    expect(() => {
      checkUploadLimits('jeeves-x', files, bytes);
    }).toThrow(expect.objectContaining({ code: 'OVER_LIMITS' }));
  });
});
