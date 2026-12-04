/**
 * The concurrency limit: at most `max` tasks run, waiters start in arrival order as slots free, a slot is held until the task settles (also when it fails), and an aborted waiter never runs.
 */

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
  it('runs at most max tasks, then the waiters in arrival order', async () => {
    const limit = createConcurrencyLimit(2);
    const started: string[] = [];
    const [a, b, c, d] = ['a', 'b', 'c', 'd'].map((n) => gate(started, n));
    const settled = Promise.allSettled(
      [a, b, c, d].map((g) => limit.run(g.task)),
    );
    await tick();
    expect(started).toEqual(['a', 'b']);

    b.settle().resolve();
    await tick();
    expect(started).toEqual(['a', 'b', 'c']);

    // A failed task frees its slot too.
    a.settle().reject(new Error('boom'));
    await tick();
    expect(started).toEqual(['a', 'b', 'c', 'd']);

    c.settle().resolve();
    d.settle().resolve();
    await expect(settled).resolves.toEqual([
      { status: 'rejected', reason: new Error('boom') },
      { status: 'fulfilled', value: 'b' },
      { status: 'fulfilled', value: 'c' },
      { status: 'fulfilled', value: 'd' },
    ]);
    // Every slot is free again: two new tasks start at once.
    const [e, f] = ['e', 'f'].map((n) => gate(started, n));
    void limit.run(e.task);
    void limit.run(f.task);
    await tick();
    expect(started.slice(-2)).toEqual(['e', 'f']);
  });

  it('holds a slot while its task runs, even after the caller stopped waiting', async () => {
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
  });

  it('takes an aborted waiter out of the queue without running it', async () => {
    const limit = createConcurrencyLimit(1);
    const started: string[] = [];
    const first = gate(started, 'first');
    void limit.run(first.task);
    const controller = new AbortController();
    const skipped = limit.run(gate(started, 'skipped').task, controller.signal);
    const last = gate(started, 'last');
    const lastRun = limit.run(last.task);
    await tick();
    controller.abort(new Error('gave up'));
    await expect(skipped).rejects.toThrow('gave up');

    first.settle().resolve();
    await tick();
    expect(started).toEqual(['first', 'last']);
    last.settle().resolve();
    await expect(lastRun).resolves.toBe('last');
  });

  it('refuses a task whose signal already aborted, and a bad max', async () => {
    const limit = createConcurrencyLimit(1);
    const started: string[] = [];
    await expect(
      limit.run(gate(started, 'x').task, AbortSignal.abort(new Error('no'))),
    ).rejects.toThrow('no');
    expect(started).toEqual([]);
    // It took no slot: the next task starts at once.
    void limit.run(gate(started, 'y').task);
    await tick();
    expect(started).toEqual(['y']);
    expect(() => createConcurrencyLimit(0)).toThrow(RangeError);
    expect(() => createConcurrencyLimit(1.5)).toThrow(RangeError);
  });

  it("ignores a granted waiter's signal: aborting it later drops no other waiter (#351 finding 8)", async () => {
    const limit = createConcurrencyLimit(1);
    const started: string[] = [];
    const a = gate(started, 'a');
    const b = gate(started, 'b');
    const c = gate(started, 'c');
    const abortB = new AbortController();
    const ran = [
      limit.run(a.task),
      limit.run(b.task, abortB.signal),
      limit.run(c.task),
    ];
    await tick();
    a.settle().resolve();
    await tick();
    expect(started).toEqual(['a', 'b']);
    abortB.abort(new Error('late'));
    b.settle().resolve();
    await tick();
    expect(started).toEqual(['a', 'b', 'c']);
    c.settle().resolve();
    await expect(Promise.all(ran)).resolves.toEqual(['a', 'b', 'c']);
  });
});
