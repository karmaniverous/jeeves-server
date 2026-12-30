import { expect, it, vi } from 'vitest';

import { createClickQueue } from './clickQueue';

it(
  "a save that hangs on one file doesn't hold back another's",
  {
    meta: {
      harm: 'silent-failure',
      catches:
        'A box ticked in one file waits for an answer about another, and is lost without a message when the page is closed.',
    },
  },
  async () => {
    const queue = createClickQueue();
    const click = { index: 0, checked: true };
    void queue.send(
      { reqPath: 'j/a.md', ...click },
      () => new Promise(() => undefined),
    );
    const save = vi.fn(() => Promise.resolve('saved'));
    void queue.send({ reqPath: 'j/b.md', ...click }, save);
    await vi.waitFor(() => {
      expect(save).toHaveBeenCalledOnce();
    });
    await vi.waitFor(() => {
      expect(queue.isWaiting('j/b.md')).toBe(false);
    });
    expect(queue.isWaiting('j/a.md')).toBe(true);
  },
);
