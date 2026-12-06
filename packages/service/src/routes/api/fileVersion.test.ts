// @vitest-environment node
/**
 * The version checks of a whole-file write: a missing path and a folder are refused with the caller's messages, a stale hash is 409, and a file's hash is computed as a stream, never by reading the whole file into memory, so a replace link can be issued for a file of any size (#364 review).
 */

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import {
  requireExistingFile,
  requireVersion,
  sha256OfFile,
} from './fileVersion.js';

let dir: string;
let file: string;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'file-version-'));
  file = path.join(dir, 'a.bin');
});

afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(dir, { recursive: true, force: true });
});

const MESSAGES = { notFound: 'gone', notAFile: 'folder' };

it('hashes a file as a stream, never reading it whole', async () => {
  // More than one stream chunk (64 KiB).
  const bytes = Buffer.alloc(300 * 1024, 7);
  fs.writeFileSync(file, bytes);
  const readFile = vi.spyOn(fs.promises, 'readFile');
  expect(await sha256OfFile(file)).toBe(
    createHash('sha256').update(bytes).digest('hex'),
  );
  expect(readFile).not.toHaveBeenCalled();
});

it('refuses a missing path and a folder with the caller’s messages', async () => {
  await expect(requireExistingFile(file, MESSAGES)).rejects.toMatchObject({
    statusCode: 404,
    message: 'gone',
  });
  await expect(requireExistingFile(dir, MESSAGES)).rejects.toMatchObject({
    statusCode: 400,
    message: 'folder',
  });
});

it('accepts the version the file holds, in any case, and refuses another (409)', async () => {
  fs.writeFileSync(file, 'x');
  const sha = createHash('sha256').update('x').digest('hex');
  await expect(
    requireVersion(file, sha.toUpperCase(), 'stale'),
  ).resolves.toBeUndefined();
  await expect(
    requireVersion(file, '0'.repeat(64), 'stale'),
  ).rejects.toMatchObject({ statusCode: 409, message: 'stale' });
});
