import { describe, expect, it } from 'vitest';

import { createConcurrencyLimit } from './concurrencyLimit.js';

/** A task the test settles by hand, recording when it starts. */
function gate(started: string[], name: string) {
  let settle: { resolve: () => void; reject: (err: Error) => void } = {
    resolve: () => undefined,
    reject: () => undefined,
  };
  const task = () =>
    new Promise<string>((resolve, reject) => {
      started.push(name);
      settle = {
        resolve: () => {
          resolve(name);
        },
        reject,
      };
    });
  return { task, settle: () => settle };
}

/** Let queued promise callbacks run. */
const tick = () => new Promise((resolve) => setImmediate(resolve));

describe('createConcurrencyLimit', () => {
  it(
    'holds a slot while its task runs, even after the caller stopped waiting',
    {
      meta: {
        harm: 'outage',
        catches:
          'A place is given away while its work still runs, so more run at once than the host can take.',
      },
    },
    async () => {
      const limit = createConcurrencyLimit(1);
      const started: string[] = [];
      const slow = gate(started, 'slow');
      void limit.run(slow.task);
      const next = gate(started, 'next');
      const waiting = limit.run(next.task);
      await tick();
      expect(started).toEqual(['slow']);
      slow.settle().resolve();
      await tick();
      expect(started).toEqual(['slow', 'next']);
      next.settle().resolve();
      await expect(waiting).resolves.toBe('next');
    },
  );
});
