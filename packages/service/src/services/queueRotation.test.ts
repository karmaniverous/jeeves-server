import fs from 'node:fs';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  incidents,
  makeQueueFixture,
  type QueueFixture,
  queueLine,
  recordingRunner,
} from '../testing/queueFixture.js';

let fx: QueueFixture;

vi.mock('../config/index.js', () => ({ getConfig: () => fx }));

async function load() {
  vi.resetModules();
  return {
    ...(await import('./queueProcessor.js')),
    ...(await import('./eventQueue.js')),
    ...(await import('./eventLog.js')),
  };
}

const read = (p: string) =>
  fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '';

beforeEach(() => {
  fx = makeQueueFixture();
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(fx.dir, { recursive: true, force: true });
});

describe('rotation', () => {
  const rotateBytes = 2 * queueLine('a').length - 1;

  it(
    'rotates a caught-up queue over the threshold; nothing lost or replayed',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'Events are lost, or run twice, when the queue file is changed over.',
      },
    },
    async () => {
      const { drainOnce, enqueue } = await load();
      fs.writeFileSync(fx.eventQueuePath, queueLine('a') + queueLine('b'));
      const { ran, run } = recordingRunner();
      expect(await drainOnce({ run, rotateBytes })).toBe(true);
      // Caught up and over the threshold: rotate; an append waits for it.
      const rotating = drainOnce({ run, rotateBytes });
      const appended = enqueue('c', 'true', {}, 1000);
      await Promise.all([rotating, appended]);
      expect(read(`${fx.eventQueuePath}.1`)).toBe(
        queueLine('a') + queueLine('b'),
      );
      expect(read(fx.eventQueuePath)).toContain('"event":"c"');
      await drainOnce({ run, rotateBytes });
      await drainOnce({ run, rotateBytes });
      expect(ran).toEqual(['a', 'b', 'c']);
      expect(incidents(fx, 'queue_rewound')).toEqual([]);
      expect(incidents(fx, 'queue_cursor_reset')).toEqual([]);
    },
  );

  it(
    'waits while an event has come that has not run yet',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'An event that arrives just before the queue file is changed over never runs.',
      },
    },
    async () => {
      const { drainOnce, enqueue } = await load();
      fs.writeFileSync(fx.eventQueuePath, queueLine('a') + queueLine('b'));
      const { ran, run } = recordingRunner();
      await drainOnce({ run, rotateBytes });
      // The event gets the queue's lock first; the rotation waits behind it.
      const appended = enqueue('c', 'true', {}, 1000);
      const rotating = drainOnce({ run, rotateBytes });
      await Promise.all([appended, rotating]);
      await drainOnce({ run, rotateBytes });
      expect(ran).toEqual(['a', 'b', 'c']);
    },
  );
});
