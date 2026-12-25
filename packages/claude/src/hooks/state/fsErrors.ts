/**
 * File system errors of the session state's files: telling one by its code, and waiting out the ones Windows gives while another process still has a file open. Sleeps between tries.
 *
 * @packageDocumentation
 */

import { setTimeout as sleep } from 'node:timers/promises';

/**
 * Whether an error is a file system error with this code.
 *
 * @param error - The error.
 * @param code - `EEXIST`, `ENOENT`, …
 * @returns Whether it is.
 */
export const isFsError = (error: unknown, code: string): boolean =>
  error instanceof Error && 'code' in error && error.code === code;

/** The errors Windows gives for a file that is open elsewhere, or is being removed. */
const BUSY = ['EPERM', 'EACCES', 'EBUSY'];

/** How often {@link whileBusy} tries, and how long it waits in between. */
const BUSY_TRIES = 10;
const BUSY_RETRY_MS = 25;

/**
 * Does something with a file that other hooks open and remove too. On
 * Windows a file that is being removed, or that another process has open,
 * can't be opened, replaced or removed for a moment; this tries again until it
 * can, for a quarter of a second at most.
 *
 * @param action - What to do; it must be safe to try again.
 * @returns What it returns.
 * @throws Its error, when that is another one or doesn't pass.
 */
export const whileBusy = async <T>(action: () => Promise<T>): Promise<T> => {
  for (let tries = 1; ; tries++) {
    try {
      return await action();
    } catch (error) {
      const busy = BUSY.some((code) => isFsError(error, code));
      if (!busy || tries >= BUSY_TRIES) throw error;
      await sleep(BUSY_RETRY_MS);
    }
  }
};
