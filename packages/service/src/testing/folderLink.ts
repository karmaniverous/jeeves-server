/**
 * Test helper: link a folder as a junction on Windows (which needs no privilege or Developer Mode) and as a directory symlink elsewhere.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';
import path from 'node:path';

/**
 * Make `link` a link to the folder `target`.
 *
 * @param target - Path of the folder. It is resolved first, so a relative
 *   target means the same folder on every platform (a junction resolves it
 *   against the working folder, a symlink against the link's own folder).
 * @param link - Path of the link to create.
 */
export function linkFolder(target: string, link: string): void {
  fs.symlinkSync(
    path.resolve(target),
    link,
    process.platform === 'win32' ? 'junction' : 'dir',
  );
}
