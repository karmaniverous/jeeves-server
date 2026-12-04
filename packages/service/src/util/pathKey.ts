/**
 * The key one file system path is known by in-process (locks, listing caches): the resolved absolute path, lower-cased on Windows with each segment's trailing dots and spaces dropped (as Windows drops them), so two spellings of one path share a key. Pure; no file system access.
 *
 * @packageDocumentation
 */

import path from 'node:path';

/**
 * Drop each segment's trailing dots and spaces, as Windows does when it
 * opens a path (`a.md.` and `a.md ` name `a.md`). A segment of nothing but
 * dots and spaces is left alone.
 *
 * @param key - A resolved path.
 * @returns It, folded.
 */
const foldTrailingDots = (key: string): string =>
  key
    .split(/([\\/])/)
    .map((part) => (/^[. ]*$/.test(part) ? part : part.replace(/[. ]+$/, '')))
    .join('');

/**
 * The key of a file system path: resolved (absolute, `.` and `..` and
 * trailing separators removed) and, on Windows, lower-cased with each
 * segment's trailing dots and spaces dropped, where those spellings name
 * one file (so `fileWrite` and `fileMutate` of `a.md.` and `a.md` share one
 * lock; T30, #351 finding 12). Links are not followed, and a Windows 8.3
 * short name (`LONGNA~1.MD`) keys apart from its long name: those
 * spellings of one file get two keys.
 *
 * @param fsPath - A file system path.
 * @returns Its key.
 */
export const pathKey = (fsPath: string): string => {
  const resolved = path.resolve(fsPath);
  return process.platform === 'win32'
    ? foldTrailingDots(resolved.toLowerCase())
    : resolved;
};

/**
 * True when one key is another or lies beneath it.
 *
 * @param key - A key from {@link pathKey}.
 * @param folderKey - The key of a folder (or of the same path).
 * @returns Whether `key` is `folderKey` or beneath it.
 */
export function keyWithin(key: string, folderKey: string): boolean {
  if (key === folderKey) return true;
  const base = folderKey.endsWith(path.sep) ? folderKey : folderKey + path.sep;
  return key.startsWith(base);
}

/**
 * The keys of every folder above a key, nearest last (the root first).
 *
 * @param key - A key from {@link pathKey}.
 * @returns Its ancestors' keys, root first; empty for a root.
 */
export function ancestorKeys(key: string): string[] {
  const ancestors: string[] = [];
  for (let dir = path.dirname(key); ; dir = path.dirname(dir)) {
    const last = ancestors.at(-1) ?? key;
    if (dir === last) break;
    ancestors.push(dir);
  }
  return ancestors.reverse();
}
