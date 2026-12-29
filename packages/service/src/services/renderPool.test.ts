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
  it(
    'honours the configured size, and starts waiters in arrival order',
    {
      meta: {
        harm: 'outage',
        catches:
          'Too many diagrams and PDFs are made at once, which takes the host down.',
      },
    },
    async () => {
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
    },
  );

  it(
    'gives up a wait past diagrams.render.timeoutMs; that render never starts',
    {
      meta: {
        harm: 'outage',
        catches:
          'A waiting request is never given up, so the queue of diagrams and PDFs grows without end.',
      },
    },
    async () => {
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
    },
  );
});
