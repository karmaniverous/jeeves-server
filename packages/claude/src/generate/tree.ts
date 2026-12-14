/**
 * File trees as `generate()` passes them around: relative POSIX paths to bytes, with helpers to write text and JSON, pick a folder's files, and list paths in byte order. No I/O.
 *
 * @packageDocumentation
 */

/** Files by relative POSIX path (no leading `./` or `/`). */
export type FileTree = Readonly<Record<string, Uint8Array>>;

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

/**
 * A string as UTF-8 bytes.
 *
 * @param text - The text.
 * @returns Its bytes.
 */
export const utf8 = (text: string): Uint8Array => encoder.encode(text);

/**
 * UTF-8 bytes as a string.
 *
 * @param bytes - The bytes.
 * @returns The text; throws on invalid UTF-8.
 */
export const text = (bytes: Uint8Array): string => decoder.decode(bytes);

/**
 * A value as a JSON file: two-space indent and a final newline.
 *
 * @param value - The value.
 * @returns The file's bytes.
 */
export const jsonFile = (value: unknown): Uint8Array =>
  utf8(`${JSON.stringify(value, null, 2)}\n`);

/**
 * Paths in code-unit order (the default sort's, not the locale's), as the zip
 * and the hash use, so the result doesn't depend on insertion order.
 *
 * @param tree - The files.
 * @returns Their paths, sorted.
 */
export const sortedPaths = (tree: FileTree): string[] =>
  Object.keys(tree).sort();

/**
 * The files under a folder, with the folder's prefix taken off.
 *
 * @param tree - The files.
 * @param folder - A folder path without a trailing slash.
 * @returns The folder's files, by path inside it.
 */
export const subtree = (tree: FileTree, folder: string): FileTree =>
  Object.fromEntries(
    Object.entries(tree)
      .filter(([path]) => path.startsWith(`${folder}/`))
      .map(([path, bytes]) => [path.slice(folder.length + 1), bytes]),
  );

/**
 * The files of a tree under a folder.
 *
 * @param tree - The files.
 * @param folder - The folder to put them under, without a trailing slash.
 * @returns The same files, their paths prefixed.
 */
export const prefixed = (tree: FileTree, folder: string): FileTree =>
  Object.fromEntries(
    Object.entries(tree).map(([path, bytes]) => [`${folder}/${path}`, bytes]),
  );
