/**
 * `vi.waitFor` with the suite's 30-second limit: its own default is one
 * second, which a busy machine can exceed. Test-only.
 */

import { vi } from 'vitest';

/**
 * Retry a check until it passes.
 *
 * @param check - The check; it throws, or returns a promise that rejects, until the state it waits for is reached.
 * @returns What the check returns once it passes.
 */
export const waitFor = <T>(check: () => T | Promise<T>): Promise<T> =>
  vi.waitFor(check, { timeout: 30_000 });
