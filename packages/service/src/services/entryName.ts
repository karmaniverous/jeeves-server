/**
 * Which names a file or folder operation may give an entry (next-file-operations.md, Refused): no path separator, not `.` or `..`, no Windows reserved device name (`CON`, `NUL`, `COM1`, …, with or without an extension), no control character, no trailing dot or space, and on Windows no `:` (an NTFS stream). Refusal is 400 `SERVER_INVALID_PATH`. Pure.
 *
 * @packageDocumentation
 */

import { capArg, InvalidPath } from '../api/errors.js';

/** Windows device names, refused with or without an extension. */
const RESERVED = /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(\.|$)/i;

/**
 * True when a name holds a C0 control character or DEL.
 *
 * @param name - The name.
 * @returns Whether it does.
 */
const hasControl = (name: string): boolean =>
  Array.from(name).some((c) => {
    const code = c.charCodeAt(0);
    return code < 0x20 || code === 0x7f;
  });

/**
 * Why a name is refused, or null when it may be used.
 *
 * @param name - The entry name.
 * @param platform - The platform (default: this process's).
 * @returns The reason, or null.
 */
export function entryNameProblem(
  name: string,
  platform: NodeJS.Platform = process.platform,
): string | null {
  if (name === '') return 'is empty';
  if (/[\\/]/.test(name)) return 'contains a path separator';
  if (name === '.' || name === '..') return 'is . or ..';
  if (hasControl(name)) return 'contains a control character';
  if (/[. ]$/.test(name)) return 'ends with a dot or a space';
  if (RESERVED.test(name)) return 'is a reserved device name';
  if (platform === 'win32' && name.includes(':')) return 'contains a colon';
  return null;
}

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
