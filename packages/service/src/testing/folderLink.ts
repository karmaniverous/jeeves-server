/**
 * Test helper: link a folder as a junction on Windows (which needs no privilege or Developer Mode) and as a directory symlink elsewhere.
 */

import fs from 'node:fs';

/**
 * Make `link` a link to the folder `target`.
 *
 * @param target - Absolute path of the folder (a junction needs one).
 * @param link - Path of the link to create.
 */
export function linkFolder(target: string, link: string): void {
  fs.symlinkSync(
    target,
    link,
    process.platform === 'win32' ? 'junction' : 'dir',
  );
}
