/**
 * Every file below a folder with its text, to show that a call changed nothing. Reads the file system. Test support.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';
import path from 'node:path';

/**
 * The files below a folder.
 *
 * @param folder - The folder.
 * @returns The text of each, by its path from the folder with forward slashes.
 */
export const filesIn = (folder: string): Record<string, string> =>
  Object.fromEntries(
    fs
      .readdirSync(folder, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => path.join(entry.parentPath, entry.name))
      .map((file) => [
        path.relative(folder, file).replaceAll('\\', '/'),
        fs.readFileSync(file, 'utf8'),
      ]),
  );
