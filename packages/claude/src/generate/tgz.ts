/**
 * An npm package file (`.tgz`) of a file tree, as `npm pack` lays one out (each file under `package/`), the same bytes for the same files: byte order, fixed owner, permissions and timestamps, and no timestamp in the gzip header. Pure.
 *
 * @packageDocumentation
 */

import { gzipSync } from 'fflate';

import { type FileTree, sortedPaths, utf8 } from './tree.js';

/** A tar block's size. */
const BLOCK = 512;

/** Every entry's time, the one `npm pack` writes: 1985-10-26 08:15:00 UTC. */
const MTIME = 499_162_500;

/** `-rw-r--r--`; npm makes a package's commands executable as it installs. */
const MODE = 0o644;

/** What the header's name field holds. */
const NAME_BYTES = 100;

/**
 * A number as a tar header writes one: octal, zero-padded, then a NUL.
 *
 * @param value - The number.
 * @param width - The field's width, the NUL included.
 * @returns The field.
 */
const octal = (value: number, width: number): string =>
  `${value.toString(8).padStart(width - 1, '0')}\0`;

/**
 * One entry: its ustar header, then its contents padded to whole blocks.
 *
 * @param type - The entry's type: `0` a file, `x` a pax header.
 * @param name - Its name's bytes, cut to the field's width.
 * @param contents - Its contents.
 * @returns The entry's blocks.
 */
const entry = (
  type: '0' | 'x',
  name: Uint8Array,
  contents: Uint8Array,
): Uint8Array => {
  const blocks = new Uint8Array(
    BLOCK + Math.ceil(contents.length / BLOCK) * BLOCK,
  );
  const header = blocks.subarray(0, BLOCK);
  header.set(name.subarray(0, NAME_BYTES), 0);
  const fields: [number, string][] = [
    [100, octal(MODE, 8)],
    [108, octal(0, 8)],
    [116, octal(0, 8)],
    [124, octal(contents.length, 12)],
    [136, octal(MTIME, 12)],
    // The checksum is taken with its own field as spaces.
    [148, ' '.repeat(8)],
    [156, type],
    [257, 'ustar\u000000'],
    [329, octal(0, 8)],
    [337, octal(0, 8)],
  ];
  for (const [at, field] of fields) header.set(utf8(field), at);
  const sum = header.reduce((total, byte) => total + byte, 0);
  header.set(utf8(`${octal(sum, 7)} `), 148);
  blocks.set(contents, BLOCK);
  return blocks;
};

/**
 * A pax record naming the next entry's path: `<length> path=<path>` and a
 * line break, the length counting its own digits.
 *
 * @param path - The path.
 * @returns The record.
 */
const paxPath = (path: string): Uint8Array => {
  const rest = utf8(` path=${path}\n`).length;
  let length = rest;
  while (String(length).length + rest !== length)
    length = String(length).length + rest;
  return utf8(`${String(length)} path=${path}\n`);
};

/**
 * A file's entry, after a pax header when its path doesn't fit the ustar
 * name field (too long, or not ASCII).
 *
 * @param path - The path in the archive.
 * @param contents - The file's bytes.
 * @returns The blocks.
 */
const fileEntry = (path: string, contents: Uint8Array): Uint8Array[] => {
  const name = utf8(path);
  const plain = name.length <= NAME_BYTES && name.length === path.length;
  return [
    ...(plain ? [] : [entry('x', utf8('PaxHeader'), paxPath(path))]),
    entry('0', name, contents),
  ];
};

/**
 * Packs a package's files as npm installs them.
 *
 * @param tree - The files, by path inside the package.
 * @returns The `.tgz`.
 */
export const packTgz = (tree: FileTree): Uint8Array => {
  const parts = sortedPaths(tree).flatMap((path) =>
    fileEntry(`package/${path}`, tree[path]),
  );
  // Two empty blocks end the archive.
  parts.push(new Uint8Array(2 * BLOCK));
  const tar = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
  let at = 0;
  for (const part of parts) {
    tar.set(part, at);
    at += part.length;
  }
  return gzipSync(tar, { level: 9, mtime: 0 });
};
