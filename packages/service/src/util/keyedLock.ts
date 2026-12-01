/**
 * Shared and exclusive locks by key, in-process: first come, first served, so a waiting exclusive request holds back shared requests that come after it. No I/O; the building block of the path lock manager (`lockManager.ts`).
 *
 * @packageDocumentation
 */

/** How a key is held: with others (`shared`) or alone (`exclusive`). */
export type LockMode = 'shared' | 'exclusive';

/** A request waiting for its key. */
interface Waiter {
  mode: LockMode;
  grant: () => void;
}

/** One key's holders and waiters. */
interface KeyState {
  /** How many shared holders. */
  shared: number;
  /** Whether an exclusive holder has it. */
  exclusive: boolean;
  /** Requests waiting, oldest first. */
  queue: Waiter[];
}

/** Every key held or waited for; a key is dropped once idle. */
const table = new Map<string, KeyState>();

/** Whether a request in `mode` can be granted next to the holders. */
const fits = (state: KeyState, mode: LockMode): boolean =>
  !state.exclusive && (mode === 'shared' || state.shared === 0);

/** Record a granted request. */
function take(state: KeyState, mode: LockMode): void {
  if (mode === 'exclusive') state.exclusive = true;
  else state.shared += 1;
}

/**
 * Take `key` in `mode`, waiting behind every earlier request for it.
 *
 * @param key - The key.
 * @param mode - Shared or exclusive.
 * @returns Resolves once the key is held.
 */
export function acquire(key: string, mode: LockMode): Promise<void> {
  let state = table.get(key);
  if (!state) {
    state = { shared: 0, exclusive: false, queue: [] };
    table.set(key, state);
  }
  // Nobody jumps the queue: a shared request waits behind a waiting
  // exclusive one even while only shared holders have the key.
  if (state.queue.length === 0 && fits(state, mode)) {
    take(state, mode);
    return Promise.resolve();
  }
  const waiting = state;
  return new Promise((grant) => waiting.queue.push({ mode, grant }));
}

/**
 * Give back `key`, held in `mode`, and grant the waiters that now fit.
 *
 * @param key - The key.
 * @param mode - The mode it was taken in.
 */
export function release(key: string, mode: LockMode): void {
  const state = table.get(key) as KeyState;
  if (mode === 'exclusive') state.exclusive = false;
  else state.shared -= 1;

  while (state.queue.length > 0 && fits(state, state.queue[0].mode)) {
    const next = state.queue.shift() as Waiter;
    take(state, next.mode);
    next.grant();
  }
  // Nobody holds it, so nobody waits: the first waiter would have fit.
  if (!state.exclusive && state.shared === 0) table.delete(key);
}

/** How many keys are held or waited for (idle keys are dropped). */
export const activeKeyCount = (): number => table.size;
