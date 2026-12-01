/**
 * Tests of the keyed shared and exclusive lock: who may hold a key
 * together, first-come order and dropping idle keys.
 */

import { describe, expect, it } from 'vitest';

import { acquire, activeKeyCount, release } from './keyedLock.js';

/** Whether a promise has settled by the next macrotask. */
async function isDone(promise: Promise<unknown>): Promise<boolean> {
  let done = false;
  void promise.then(() => {
    done = true;
  });
  await new Promise((resolve) => setTimeout(resolve, 0));
  return done;
}

describe('keyed lock', () => {
  it('lets shared holders in together', async () => {
    await acquire('k', 'shared');
    expect(await isDone(acquire('k', 'shared'))).toBe(true);
    release('k', 'shared');
    release('k', 'shared');
    expect(activeKeyCount()).toBe(0);
  });

  it('keeps an exclusive request out until every shared holder leaves', async () => {
    await acquire('k', 'shared');
    await acquire('k', 'shared');
    const exclusive = acquire('k', 'exclusive');
    expect(await isDone(exclusive)).toBe(false);
    release('k', 'shared');
    expect(await isDone(exclusive)).toBe(false);
    release('k', 'shared');
    expect(await isDone(exclusive)).toBe(true);
    release('k', 'exclusive');
    expect(activeKeyCount()).toBe(0);
  });

  it('keeps shared requests out while an exclusive holder has the key', async () => {
    await acquire('k', 'exclusive');
    const shared = acquire('k', 'shared');
    expect(await isDone(shared)).toBe(false);
    release('k', 'exclusive');
    expect(await isDone(shared)).toBe(true);
    release('k', 'shared');
  });

  it('queues a shared request behind a waiting exclusive one', async () => {
    await acquire('k', 'shared');
    const exclusive = acquire('k', 'exclusive');
    const lateShared = acquire('k', 'shared');
    expect(await isDone(lateShared)).toBe(false);

    release('k', 'shared');
    expect(await isDone(exclusive)).toBe(true);
    expect(await isDone(lateShared)).toBe(false);

    release('k', 'exclusive');
    expect(await isDone(lateShared)).toBe(true);
    release('k', 'shared');
    expect(activeKeyCount()).toBe(0);
  });

  it('grants every shared request queued together, and no further', async () => {
    await acquire('k', 'exclusive');
    const first = acquire('k', 'shared');
    const second = acquire('k', 'shared');
    const exclusive = acquire('k', 'exclusive');
    release('k', 'exclusive');
    expect(await isDone(first)).toBe(true);
    expect(await isDone(second)).toBe(true);
    expect(await isDone(exclusive)).toBe(false);
    release('k', 'shared');
    release('k', 'shared');
    expect(await isDone(exclusive)).toBe(true);
    release('k', 'exclusive');
    expect(activeKeyCount()).toBe(0);
  });

  it('keeps keys apart', async () => {
    await acquire('a', 'exclusive');
    expect(await isDone(acquire('b', 'exclusive'))).toBe(true);
    expect(activeKeyCount()).toBe(2);
    release('a', 'exclusive');
    release('b', 'exclusive');
    expect(activeKeyCount()).toBe(0);
  });
});
