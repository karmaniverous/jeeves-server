/**
 * The Markdown templates as they are on disk, by the names the code gives them. An import that points at another file would otherwise give a hook the wrong message unnoticed. Test support only.
 *
 * @packageDocumentation
 */

import { readdir, readFile } from 'node:fs/promises';

/**
 * Reads a folder of templates.
 *
 * @param folder - The folder under `content/`.
 * @returns Each file's text, with `copy-extra.md` as `copyExtra`.
 */
export const templateFiles = async (
  folder: string,
): Promise<Record<string, string>> => {
  const dir = new URL(`../../content/${folder}/`, import.meta.url);
  const files = await readdir(dir);
  return Object.fromEntries(
    await Promise.all(
      files.map(async (file) => [
        file
          .replace(/\.md$/, '')
          .replace(/-(\w)/g, (_, letter: string) => letter.toUpperCase()),
        await readFile(new URL(file, dir), 'utf8'),
      ]),
    ),
  ) as Record<string, string>;
};
