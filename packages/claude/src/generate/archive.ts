/**
 * Byte-reproducible zips and the tree hash behind a plugin's version (Claude plugin spec Decision 44): files in byte order, fixed timestamps and permissions; claude.ai's upload limits. Pure, apart from hashing.
 *
 * @packageDocumentation
 */

import { createHash } from 'node:crypto';

import { type Zippable, zipSync } from 'fflate';

import { GenerateError } from './errors.js';
import { type FileTree, sortedPaths, utf8 } from './tree.js';

/** claude.ai's plugin upload takes at most this many files. */
export const MAX_UPLOAD_FILES = 5000;

/** claude.ai's plugin upload takes a zip of at most this many bytes. */
export const MAX_UPLOAD_BYTES = 200 * 1024 * 1024;

/**
 * Every entry's time: the zip format's earliest. fflate writes the date's
 * local fields, so local midnight, made when zipping (the zone can change),
 * gives the same bytes in every zone.
 *
 * @returns 1980-01-01 00:00:00, local time.
 */
const zipEpoch = (): Date => new Date(1980, 0, 1, 0, 0, 0);

/** Unix `-rw-r--r--`, in the external attributes' high 16 bits. */
const FILE_ATTRS = (0o100644 << 16) >>> 0;

/** Made on Unix, so readers apply the permissions above. */
const OS_UNIX = 3;

/**
 * The SHA-256 of bytes, in lowercase hex.
 *
 * @param bytes - The bytes.
 * @returns The digest.
 */
export const sha256 = (bytes: Uint8Array): string =>
  createHash('sha256').update(bytes).digest('hex');

/**
 * The hash of a tree: each path and its contents, in byte order, each part
 * prefixed by its length so no two trees hash alike.
 *
 * @param tree - The files.
 * @returns The digest, in lowercase hex.
 */
export const treeHash = (tree: FileTree): string => {
  const hash = createHash('sha256');
  for (const path of sortedPaths(tree)) {
    const name = utf8(path);
    const bytes = tree[path];
    hash.update(`${String(name.length)}:`).update(name);
    hash.update(`${String(bytes.length)}:`).update(bytes);
  }
  return hash.digest('hex');
};

/**
 * A plugin's version: the package's version with the first 8 hex of the
 * tree's hash as build metadata.
 *
 * @param packageVersion - The package's version.
 * @param tree - The plugin's files, the manifest without `version`.
 * @returns `<package version>+<hash 8>`.
 */
export const pluginVersion = (packageVersion: string, tree: FileTree): string =>
  `${packageVersion.replace(/\+.*$/, '')}+${treeHash(tree).slice(0, 8)}`;

/**
 * A zip of a tree that is the same bytes for the same files.
 *
 * @param tree - The files.
 * @returns The zip.
 */
export const zipTree = (tree: FileTree): Uint8Array => {
  const entries: Zippable = {};
  const mtime = zipEpoch();
  for (const path of sortedPaths(tree))
    entries[path] = [
      tree[path],
      { mtime, os: OS_UNIX, attrs: FILE_ATTRS, level: 9 },
    ];
  return zipSync(entries);
};

/**
 * Refuses a plugin over claude.ai's upload limits.
 *
 * @param name - The plugin's name, for the message.
 * @param files - How many files it has.
 * @param bytes - Its zip's size.
 * @throws GenerateError (`OVER_LIMITS`).
 */
export const checkUploadLimits = (
  name: string,
  files: number,
  bytes: number,
): void => {
  if (files > MAX_UPLOAD_FILES || bytes > MAX_UPLOAD_BYTES)
    throw new GenerateError(
      'OVER_LIMITS',
      `${name} is over claude.ai's upload limits (${String(MAX_UPLOAD_FILES)} files, ${String(MAX_UPLOAD_BYTES)} bytes): ${String(files)} files, ${String(bytes)} bytes.`,
    );
};
