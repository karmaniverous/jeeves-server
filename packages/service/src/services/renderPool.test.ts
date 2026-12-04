/**
 * The render pool on its own: the configured size is honoured, waiters start in arrival order, a waiter past `diagrams.render.timeoutMs` (or whose signal aborts) never starts, and a started render keeps its slot until it ends.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

const config = vi.hoisted(() => ({
  diagrams: { render: { timeoutMs: 5000, maxConcurrent: 2 } },
}));
vi.mock('../config/index.js', () => ({ getConfig: () => config }));

const { configureRenderPool, inRenderSlot, RenderWaitTimeout } =
  await import('./renderPool.js');

/** A render the test ends by hand. */
function held() {
  let end: () => void = () => undefined;
  const started = vi.fn();
  const render = () => {
    started();
    return new Promise<string>((resolve) => {
      end = () => {
        resolve('done');
      };
    });
  };
  return {
    render,
    started,
    end: () => {
      end();
    },
  };
}

/** Let queued promise callbacks run. */
const tick = () => new Promise((resolve) => setImmediate(resolve));

beforeEach(() => {
  config.diagrams.render.timeoutMs = 5000;
  configureRenderPool(2);
});

describe('inRenderSlot', () => {
  it('honours the configured size, and starts waiters in arrival order', async () => {
    configureRenderPool(3);
    const renders = [1, 2, 3, 4, 5].map(() => held());
    const results = renders.map((r) => inRenderSlot(r.render));
    await tick();
    expect(renders.map((r) => r.started.mock.calls.length)).toEqual([
      1, 1, 1, 0, 0,
    ]);
    renders[1].end();
    await tick();
    expect(renders[3].started).toHaveBeenCalled();
    expect(renders[4].started).not.toHaveBeenCalled();
    renders[0].end();
    await tick();
    renders.slice(2).forEach((r) => {
      r.end();
    });
    await expect(Promise.all(results)).resolves.toHaveLength(5);
  });

  it('sizes itself from config when nothing configured it', async () => {
    vi.resetModules();
    config.diagrams.render.maxConcurrent = 1;
    try {
      const fresh = await import('./renderPool.js');
      const [a, b] = [held(), held()];
      const results = [
        fresh.inRenderSlot(a.render),
        fresh.inRenderSlot(b.render),
      ];
      await tick();
      expect(b.started).not.toHaveBeenCalled();
      a.end();
      await tick();
      b.end();
      await expect(Promise.all(results)).resolves.toEqual(['done', 'done']);
    } finally {
      config.diagrams.render.maxConcurrent = 2;
    }
  });

  it('gives up a wait past diagrams.render.timeoutMs; that render never starts', async () => {
    config.diagrams.render.timeoutMs = 30;
    const [a, b, c] = [held(), held(), held()];
    const running = [inRenderSlot(a.render), inRenderSlot(b.render)];
    await expect(inRenderSlot(c.render)).rejects.toBeInstanceOf(
      RenderWaitTimeout,
    );
    expect(c.started).not.toHaveBeenCalled();
    // The started renders outlive the limit and keep their slots.
    const d = held();
    const late = inRenderSlot(d.render);
    await tick();
    expect(d.started).not.toHaveBeenCalled();
    a.end();
    await tick();
    expect(d.started).toHaveBeenCalled();
    b.end();
    d.end();
    await expect(Promise.all([...running, late])).resolves.toHaveLength(3);
  });

  it("gives up a wait when the caller's signal aborts first", async () => {
    const [a, b, c] = [held(), held(), held()];
    const running = [inRenderSlot(a.render), inRenderSlot(b.render)];
    const caller = new AbortController();
    const waiting = inRenderSlot(c.render, caller.signal);
    caller.abort(new Error('caller gave up'));
    await expect(waiting).rejects.toThrow('caller gave up');
    a.end();
    b.end();
    await Promise.all(running);
    expect(c.started).not.toHaveBeenCalled();
  });

  it('does not time out a render that started in time', async () => {
    config.diagrams.render.timeoutMs = 20;
    const a = held();
    const result = inRenderSlot(a.render);
    await new Promise((resolve) => setTimeout(resolve, 40));
    a.end();
    await expect(result).resolves.toBe('done');
  });

  it('stops its wait timer once the render has started (#351 finding 8)', async () => {
    vi.useFakeTimers();
    try {
      const a = held();
      const result = inRenderSlot(a.render);
      await vi.advanceTimersByTimeAsync(0);
      expect(a.started).toHaveBeenCalled();
      // The wait is over: nothing may still abort it at timeoutMs.
      expect(vi.getTimerCount()).toBe(0);
      a.end();
      await expect(result).resolves.toBe('done');
    } finally {
      vi.useRealTimers();
    }
  });
});
