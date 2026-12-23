/**
 * `vi.waitFor` with a 20-second limit: its own default is one second,
 * which a busy machine can exceed. It stays below the test's own 30 seconds, so
 * a check that never passes reports its assertion, not a timeout. Test-only.
 */

import { vi } from 'vitest';

/**
 * Retry a check until it passes.
 *
 * @param check - The check; it throws, or returns a promise that rejects, until the state it waits for is reached.
 * @returns What the check returns once it passes.
 */
export const waitFor = <T>(check: () => T | Promise<T>): Promise<T> =>
  vi.waitFor(check, { timeout: 20_000 });
