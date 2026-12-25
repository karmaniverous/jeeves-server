import { gunzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';

import { packTgz } from './tgz.js';
import { type FileTree, text, utf8 } from './tree.js';

/** One entry of a tar archive, as read back. */
interface Entry {
  name: string;
  type: string;
  mode: string;
  mtime: string;
  contents: string;
}

/** Reads a `.tgz` back: every header's checksum is checked. */
const unpack = (tgz: Uint8Array): Entry[] => {
  const tar = gunzipSync(tgz);
  const entries: Entry[] = [];
  for (let at = 0; tar[at] !== 0;) {
    const header = tar.slice(at, at + 512);
    const field = (from: number, length: number): string =>
      text(header.slice(from, from + length)).replace(/\0.*$/s, '');
    const checksum = Number.parseInt(field(148, 8), 8);
    header.fill(32, 148, 156);
    expect(header.reduce((sum, byte) => sum + byte, 0)).toBe(checksum);
    expect(field(257, 6)).toBe('ustar');
    const size = Number.parseInt(field(124, 12), 8);
    entries.push({
      name: field(0, 100),
      type: field(156, 1),
      mode: field(100, 8),
      mtime: field(136, 12),
      contents: text(tar.slice(at + 512, at + 512 + size)),
    });
    at += 512 + Math.ceil(size / 512) * 512;
  }
  return entries;
};

const tree: FileTree = {
  'package.json': utf8('{}'),
  'dist/index.js': utf8('x'.repeat(513)),
  'dist/empty.js': utf8(''),
};

describe('packTgz', () => {
  it('holds every file under package/, in byte order, with fixed facts', () => {
    const entries = unpack(packTgz(tree));
    expect(entries.map(({ name }) => name)).toEqual([
      'package/dist/empty.js',
      'package/dist/index.js',
      'package/package.json',
    ]);
    expect(entries[1].contents).toBe('x'.repeat(513));
    for (const entry of entries)
      expect(entry).toMatchObject({
        type: '0',
        mode: '0000644',
        mtime: '03560116604',
      });
  });

  it('is whole blocks, ended by two empty ones', () => {
    const tar = gunzipSync(packTgz(tree));
    expect(tar.length % 512).toBe(0);
    expect(tar.slice(-1024).every((byte) => byte === 0)).toBe(true);
  });

  it('is the same bytes whatever the insertion order, with no time in it', () => {
    const packed = packTgz(tree);
    const reversed = Object.fromEntries(Object.entries(tree).reverse());
    expect(packTgz(reversed)).toEqual(packed);
    expect([...packed.slice(4, 8)]).toEqual([0, 0, 0, 0]);
  });

  it('names a path of 100 bytes in the header', () => {
    const path = 'a'.repeat(92);
    const entries = unpack(packTgz({ [path]: utf8('x') }));
    expect(entries.map(({ name }) => name)).toEqual([`package/${path}`]);
  });

  it.each([
    'a'.repeat(93),
    'café.md',
    // Around 100 bytes, the record's own length takes a third digit.
    ...Array.from({ length: 8 }, (_, i) => `é${'a'.repeat(76 + i)}`),
  ])('names %s in a pax record before it', (path) => {
    const [pax, file] = unpack(packTgz({ [path]: utf8('x') }));
    expect(pax.type).toBe('x');
    expect(pax.contents).toBe(
      `${String(utf8(pax.contents).length)} path=package/${path}\n`,
    );
    expect(file).toMatchObject({ type: '0', contents: 'x' });
  });
});
