/**
 * The one pool of local diagram render slots (rows T27b, T27c): at most `diagrams.render.maxConcurrent` mermaid-cli or PlantUML jar renders run at once, first come first served, whoever asks and by whatever path. A render waits for a slot at most `diagrams.render.timeoutMs`; one that gives up never starts, and one that started keeps its slot until its process ends. In-memory; reads config.
 *
 * @packageDocumentation
 */

import { getConfig } from '../config/index.js';
import {
  type ConcurrencyLimit,
  createConcurrencyLimit,
} from '../util/concurrencyLimit.js';

/** A render that waited for a slot past `diagrams.render.timeoutMs`. */
export class RenderWaitTimeout extends Error {
  /**
   * @param ms - How long it waited.
   */
  constructor(ms: number) {
    super(`No diagram render slot was free within ${String(ms)} ms`);
    this.name = 'RenderWaitTimeout';
  }
}

/** The pool, once sized. */
let pool: ConcurrencyLimit | undefined;

/**
 * Size the pool: at startup, from `diagrams.render.maxConcurrent`. Renders
 * already running or waiting keep the pool they joined.
 *
 * @param size - The most renders at once (a positive integer).
 * @throws RangeError when `size` is not a positive integer.
 */
export function configureRenderPool(size: number): void {
  pool = createConcurrencyLimit(size);
}

/** The pool, sized from the running config when nothing sized it yet. */
function renderPool(): ConcurrencyLimit {
  pool ??= createConcurrencyLimit(getConfig().diagrams.render.maxConcurrent);
  return pool;
}

/**
 * Run one local render (its child process) in a render slot.
 *
 * @remarks
 * Never nest: a render holding a slot must not wait for another.
 *
 * @param render - Starts the render; its slot is held until it settles.
 * @param signal - The caller giving up: aborting it while the render
 *   waits takes it out of the queue with the signal's reason.
 * @returns What `render` returns.
 * @throws {@link RenderWaitTimeout} when no slot was free within
 *   `diagrams.render.timeoutMs`; the signal's reason when it aborted first.
 */
export async function inRenderSlot<T>(
  render: () => Promise<T>,
  signal?: AbortSignal,
): Promise<T> {
  const waitMs = getConfig().diagrams.render.timeoutMs;
  const waited = new AbortController();
  const timer = setTimeout(() => {
    waited.abort(new RenderWaitTimeout(waitMs));
  }, waitMs);
  const giveUp = signal
    ? AbortSignal.any([signal, waited.signal])
    : waited.signal;
  try {
    return await renderPool().run(() => {
      clearTimeout(timer);
      return render();
    }, giveUp);
  } finally {
    clearTimeout(timer);
  }
}
