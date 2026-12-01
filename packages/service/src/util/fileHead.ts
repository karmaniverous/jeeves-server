/**
 * The first bytes of a file, read without loading the rest: enough to tell an image's type or whether a file is text. Reads the file system.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';

/**
 * Read up to `bytes` bytes from the start of a file.
 *
 * @param fsPath - The file.
 * @param bytes - How many bytes at most.
 * @returns The bytes read (fewer for a shorter file).
 */
export function readHead(fsPath: string, bytes: number): Buffer {
  const head = Buffer.alloc(bytes);
  const fd = fs.openSync(fsPath, 'r');
  try {
    return head.subarray(0, fs.readSync(fd, head, 0, bytes, 0));
  } finally {
    fs.closeSync(fd);
  }
}
