/**
 * A concurrency limit: runs at most `max` tasks at once, the rest waiting in arrival order; a slot is held until the task itself settles, and a waiter whose signal aborts leaves the queue without running. In-memory, no I/O.
 *
 * @packageDocumentation
 */

/** A concurrency limit ({@link createConcurrencyLimit}). */
export interface ConcurrencyLimit {
  /**
   * Run `task` in a free slot, waiting for one when all are taken.
   *
   * @param task - The work; its slot is held until its promise settles.
   * @param signal - Aborting it while the task waits takes it out of the
   *   queue: the task never runs and the returned promise rejects with the
   *   signal's reason. A task that has started runs on.
   * @returns What the task returns.
   */
  run: <T>(task: () => Promise<T>, signal?: AbortSignal) => Promise<T>;
  /** Tasks running now. */
  readonly running: number;
  /** Tasks waiting for a slot. */
  readonly waiting: number;
}

/**
 * Create a concurrency limit.
 *
 * @param max - The most tasks that run at once (a positive integer).
 * @returns The limit.
 * @throws RangeError when `max` is not a positive integer.
 */
export function createConcurrencyLimit(max: number): ConcurrencyLimit {
  if (!Number.isInteger(max) || max < 1)
    throw new RangeError(`max must be a positive integer, not ${String(max)}`);
  let running = 0;
  const queue: (() => void)[] = [];

  /** Free a slot: hand it to the next waiter, else return it. */
  const release = () => {
    const next = queue.shift();
    if (next) next();
    else running -= 1;
  };

  /** A slot: at once when one is free, else when a running task ends. */
  const acquire = (signal?: AbortSignal): Promise<void> => {
    if (signal?.aborted) return Promise.reject(signal.reason as Error);
    if (running < max) {
      running += 1;
      return Promise.resolve();
    }
    return new Promise<void>((resolve, reject) => {
      const grant = () => {
        signal?.removeEventListener('abort', leave);
        resolve();
      };
      const leave = () => {
        queue.splice(queue.indexOf(grant), 1);
        reject(signal?.reason as Error);
      };
      queue.push(grant);
      signal?.addEventListener('abort', leave, { once: true });
    });
  };

  return {
    run: async (task, signal) => {
      await acquire(signal);
      try {
        return await task();
      } finally {
        release();
      }
    },
    get running() {
      return running;
    },
    get waiting() {
      return queue.length;
    },
  };
}
