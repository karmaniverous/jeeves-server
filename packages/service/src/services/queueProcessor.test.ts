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

/** Fresh modules (processor state, append hygiene) for each test. */
async function load() {
  vi.resetModules();
  return {
    ...(await import('./queueProcessor.js')),
    ...(await import('./queueHealth.js')),
    ...(await import('./eventQueue.js')),
    ...(await import('./eventLog.js')),
  };
}

const cursorOffset = () =>
  (
    JSON.parse(fs.readFileSync(fx.eventQueueCursorPath, 'utf8')) as {
      offset: number;
    }
  ).offset;

const size = () => fs.statSync(fx.eventQueuePath).size;

beforeEach(() => {
  fx = makeQueueFixture();
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.spyOn(console, 'debug').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(fx.dir, { recursive: true, force: true });
});

describe('drainOnce', () => {
  it(
    'leaves a torn last line until it is completed',
    {
      meta: {
        harm: 'data-loss',
        catches: 'An event that is still being written is skipped.',
      },
    },
    async () => {
      const { drainOnce } = await load();
      const line = queueLine('b');
      fs.writeFileSync(fx.eventQueuePath, queueLine('a') + line.slice(0, 20));
      const { ran, run } = recordingRunner();
      await drainOnce({ run });
      expect(ran).toEqual(['a']);
      expect(cursorOffset()).toBe(queueLine('a').length);
      fs.appendFileSync(fx.eventQueuePath, line.slice(20));
      await drainOnce({ run });
      expect(ran).toEqual(['a', 'b']);
      expect(cursorOffset()).toBe(size());
    },
  );

  it(
    'skips a torn line followed by a new append, and runs the new entry',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'After a crash in the middle of a write, the next event is lost with the torn one.',
      },
    },
    async () => {
      const { drainOnce, enqueue } = await load();
      fs.writeFileSync(fx.eventQueuePath, queueLine('a') + '{"torn":');
      await enqueue('c', 'true', {}, 1000);
      const { ran, run } = recordingRunner();
      await drainOnce({ run });
      expect(ran).toEqual(['a', 'c']);
      expect(incidents(fx, 'queue_parse_error')).toMatchObject([
        { offset: queueLine('a').length, preview: '{"torn":' },
      ]);
      expect(cursorOffset()).toBe(size());
    },
  );

  it.each([
    ['empty', ''],
    ['non-numeric', 'abc'],
    ['garbage', '\u0000\u00ff{{'],
  ])(
    'does not replay on an %s cursor, and records the reset',
    {
      meta: {
        harm: 'unwanted-run',
        catches: 'A damaged marker makes every past event run again.',
      },
    },
    async (_l, text) => {
      const { drainOnce, getEventQueueHealth } = await load();
      fs.writeFileSync(fx.eventQueuePath, queueLine('a') + queueLine('b'));
      fs.writeFileSync(fx.eventQueueCursorPath, text);
      const { ran, run } = recordingRunner();
      await drainOnce({ run });
      expect(ran).toEqual([]);
      expect(cursorOffset()).toBe(size());
      expect(incidents(fx, 'queue_cursor_reset')).toHaveLength(1);
      expect(getEventQueueHealth().lastCursorReset).toMatch(/^\d{4}-/);
      fs.appendFileSync(fx.eventQueuePath, queueLine('c'));
      await drainOnce({ run });
      expect(ran).toEqual(['c']);
      expect(incidents(fx, 'queue_cursor_reset')).toHaveLength(1);
    },
  );

  it.each([
    ['truncated', () => queueLine('x')],
    ['replaced', () => queueLine('y') + queueLine('z')],
  ])(
    'processes a %s queue from 0 and records the rewind',
    {
      meta: {
        harm: 'data-loss',
        catches: 'After the queue file was replaced, new events are never run.',
      },
    },
    async (_l, next) => {
      const { drainOnce, getEventQueueHealth } = await load();
      fs.writeFileSync(fx.eventQueuePath, queueLine('a') + queueLine('b'));
      const { ran, run } = recordingRunner();
      await drainOnce({ run });
      fs.writeFileSync(fx.eventQueuePath, next());
      ran.length = 0;
      await drainOnce({ run });
      expect(ran.length).toBeGreaterThan(0);
      expect(ran).not.toContain('a');
      expect(incidents(fx, 'queue_rewound')).toHaveLength(1);
      expect(getEventQueueHealth().lastRewind).toMatch(/^\d{4}-/);
      expect(cursorOffset()).toBe(size());
    },
  );

  it(
    'advances the cursor only once the whole batch has settled',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'Events that were running when the server stopped are never run again.',
      },
    },
    async () => {
      const { drainOnce } = await load();
      fs.writeFileSync(fx.eventQueuePath, queueLine('a') + queueLine('b'));
      let finish: () => void = () => undefined;
      const slow = new Promise<boolean>((r) => {
        finish = () => {
          r(true);
        };
      });
      const done = drainOnce({
        run: (e) => (e.event === 'b' ? slow : Promise.resolve(true)),
      });
      await new Promise((r) => setTimeout(r, 20));
      expect(fs.existsSync(fx.eventQueueCursorPath)).toBe(false);
      finish();
      await done;
      expect(cursorOffset()).toBe(size());
    },
  );
});
