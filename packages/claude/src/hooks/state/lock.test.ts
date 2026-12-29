import { mkdir, mkdtemp, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { withLock } from './lock.js';

let dir: string;
let lock: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'jeeves-lock-'));
  lock = join(dir, 'state', 's.lock');
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

/** A lock file another hook holds, modified `ageMs` ago. */
const heldLock = async (ageMs: number, file = lock): Promise<void> => {
  await mkdir(join(dir, 'state'), { recursive: true });
  await writeFile(file, '');
  const at = new Date(Date.now() - ageMs);
  await utimes(file, at, at);
};

describe('withLock', () => {
  it(
    'removes a stale lock and takes it at once',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'After a hook is killed its lock stays for good, so the session is never saved again.',
      },
    },
    async () => {
      await heldLock(31_000);
      const result = await withLock(lock, () => Promise.resolve('ok'), {
        waitMs: 0,
      });
      expect(result).toEqual({ locked: true, value: 'ok' });
    },
  );
});
