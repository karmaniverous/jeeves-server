/**
 * `pluginSeedIn` reports a read failure that is not an `Error` (a value a
 * file system layer may throw) as text in its one-line message, keeping
 * the thrown value as the cause.
 */

import type * as FsModule from 'node:fs';

import { describe, expect, it, vi } from 'vitest';

/** The file whose read throws a plain value, and what it throws. */
const { BUSY_FILE, BUSY } = vi.hoisted(
  (): { BUSY_FILE: string; BUSY: unknown } => ({
    BUSY_FILE: '/plugin-seed/busy.json',
    BUSY: 'EBUSY: resource busy or locked',
  }),
);

vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof FsModule>();
  const readFileSync = ((...args: Parameters<typeof actual.readFileSync>) => {
    if (args[0] === BUSY_FILE) throw BUSY;
    return actual.readFileSync(...args);
  }) as typeof actual.readFileSync;
  return { ...actual, default: { ...actual, readFileSync }, readFileSync };
});

const { pluginSeedIn } = await import('./program.js');

describe('pluginSeedIn on a read that throws a non-Error', () => {
  it('names the file and the thrown value, keeping it as the cause', () => {
    let failure: unknown;
    try {
      pluginSeedIn(BUSY_FILE);
    } catch (error) {
      failure = error;
    }
    expect(failure).toBeInstanceOf(Error);
    expect((failure as Error).message).toBe(
      `cannot read the plugin's key from ${BUSY_FILE} (EBUSY: resource busy or locked)`,
    );
    expect((failure as Error).cause).toBe(BUSY);
  });
});
