/**
 * Which names a file or folder operation may give an entry
 * (next-file-operations.md, Refused): no path separator, not `.` or `..`,
 * no Windows reserved device name (`CON`, `NUL`, `COM1`, `CONIN$`,
 * `CONOUT$`, …, with or without an extension), no control character, no
 * trailing dot or space, and on Windows no `:` (an NTFS stream). The
 * service refuses such a name with 400 `SERVER_INVALID_PATH`; the web
 * client checks a new name by the same rule before sending it (T30, #351
 * findings 12 and 13). Pure and browser-safe.
 *
 * @packageDocumentation
 */

/** Windows device names, refused with or without an extension. */
const RESERVED =
  /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³]|conin\$|conout\$)(\.|$)/i;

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
 * @param windows - True when the server runs on Windows, where `:` names
 *   an NTFS stream (the web client, which can't tell, leaves that to the
 *   server).
 * @returns The reason (completing "Name … "), or null.
 */
export function entryNameProblem(name: string, windows = false): string | null {
  if (name === '') return 'is empty';
  if (/[\\/]/.test(name)) return 'contains a path separator';
  if (name === '.' || name === '..') return 'is . or ..';
  if (hasControl(name)) return 'contains a control character';
  if (/[. ]$/.test(name)) return 'ends with a dot or a space';
  if (RESERVED.test(name)) return 'is a reserved device name';
  if (windows && name.includes(':')) return 'contains a colon';
  return null;
}
