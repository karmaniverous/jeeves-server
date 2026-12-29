import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { activeKeyCount } from './keyedLock.js';
import { withFileLock, withTreeLock } from './lockManager.js';

const root = path.resolve('/locks-test');
const at = (...parts: string[]) => path.join(root, ...parts);

/** A promise the test opens by hand. */
function gate() {
  let open: () => void = () => undefined;
  const promise = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { promise, open };
}

/** Let every pending grant and callback run. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

/** Run `held` under a lock that stays held until the returned `open`. */
function hold(lock: (fn: () => Promise<void>) => Promise<void>) {
  const { promise, open } = gate();
  const done = lock(() => promise);
  return { open, done };
}

describe('withTreeLock', () => {
  it(
    'never deadlocks two operations naming the same paths in opposite orders',
    {
      meta: {
        harm: 'outage',
        catches:
          'Two operations wait for each other for good, and the files they name stay locked.',
      },
    },
    async () => {
      const edits = [at('a', 'x.md'), at('b', 'y.md')].map((file) =>
        hold((fn) => withFileLock(file, fn)),
      );
      const one = withTreeLock([at('a'), at('b')], () => Promise.resolve(1));
      const two = withTreeLock([at('b'), at('a')], () => Promise.resolve(2));
      await settle();
      for (const edit of edits) edit.open();
      await expect(Promise.all([one, two])).resolves.toEqual([1, 2]);
      expect(activeKeyCount()).toBe(0);
    },
  );
});
