/**
 * Which names a file or folder operation may give an entry (next-file-operations.md, Refused): no path separator, not `.` or `..`, no Windows reserved device name (`CON`, `NUL`, `COM1`, `CONIN$`, `CONOUT$`, …, with or without an extension), no control character, no trailing dot or space, and on Windows no `:` (an NTFS stream). Refusal is 400 `SERVER_INVALID_PATH`. The rule is core's `entryNameProblem`, which the web client checks too. Pure.
 *
 * @packageDocumentation
 */

import { entryNameProblem as problemOf } from '@karmaniverous/jeeves-server-core';

import { capArg, InvalidPath } from '../api/errors.js';

/**
 * Why a name is refused, or null when it may be used: core's rule
 * (shared with the web client), with `:` refused on Windows.
 *
 * @param name - The entry name.
 * @param platform - The platform (default: this process's).
 * @returns The reason, or null.
 */
export const entryNameProblem = (
  name: string,
  platform: NodeJS.Platform = process.platform,
): string | null => problemOf(name, platform === 'win32');

/**
 * Refuse a name an operation may not give an entry.
 *
 * @param name - The entry name.
 * @param platform - The platform (default: this process's).
 * @throws `SERVER_INVALID_PATH` (400) naming the problem.
 */
export function requireEntryName(
  name: string,
  platform: NodeJS.Platform = process.platform,
): void {
  const problem = entryNameProblem(name, platform);
  if (problem)
    throw new InvalidPath(capArg(`Name ${JSON.stringify(name)} ${problem}`));
}
