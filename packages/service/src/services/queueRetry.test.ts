import fs from 'node:fs';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { QueueEntry } from '../config/types.js';
import {
  makeQueueFixture,
  type QueueFixture,
} from '../testing/queueFixture.js';

let fx: QueueFixture;
vi.mock('../config/index.js', () => ({ getConfig: () => fx }));

/** Fresh modules for each "start" of the server. */
async function load() {
  vi.resetModules();
  return {
    ...(await import('./queueProcessor.js')),
    ...(await import('./queueRetry.js')),
    ...(await import('./eventLog.js')),
  };
}

const T0 = Date.parse('2026-12-14T05:30:00.000Z');
const FAIL = 'node -e "process.exit(3)"';

/** A queue entry, an insider route's when `insider` is given. */
const entry = (event: string, insider?: string, cmd = FAIL): QueueEntry => ({
  ts: '2026-12-14T05:29:00.000Z',
  event,
  cmd,
  body: { event },
  timeoutMs: 30_000,
  ...(insider === undefined ? {} : { insiders: true, insider }),
});
const line = (e: QueueEntry & { attempt?: number; notBefore?: string }) =>
  `${JSON.stringify(e)}\n`;
const retryFile = () => `${fx.eventQueuePath}.retry.jsonl`;
const waiting = () =>
  fs.existsSync(retryFile())
    ? fs
        .readFileSync(retryFile(), 'utf8')
        .split('\n')
        .filter(Boolean)
        .map(
          (l) =>
            JSON.parse(l) as {
              event: string;
              attempt: number;
              notBefore: string;
            },
        )
    : [];

/** A runner whose commands fail for the events named in `failing`. */
function runner(failing: Set<string>) {
  const ran: string[] = [];
  return {
    ran,
    run: (e: QueueEntry, attempt = 0) => {
      ran.push(attempt ? `${e.event}#${String(attempt)}` : e.event);
      return Promise.resolve(!failing.has(e.event));
    },
  };
}

beforeEach(() => {
  fx = makeQueueFixture();
  vi.useFakeTimers({ toFake: ['Date'], now: T0 });
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.spyOn(console, 'debug').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  fs.rmSync(fx.dir, { recursive: true, force: true });
});

describe('retries on insider routes', () => {
  it(
    'retries after 30 s, 2 min and 10 min, due retries first, then gives up',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'A conversation whose filing failed is not tried again, or without end.',
      },
    },
    async () => {
      const { drainOnce } = await load();
      fs.writeFileSync(fx.eventQueuePath, line(entry('t', 'ann@example.com')));
      const { ran, run } = runner(new Set(['t']));
      await drainOnce({ run });
      for (const [wait, attempt] of [
        [30_000, 1],
        [120_000, 2],
        [600_000, 3],
      ]) {
        vi.advanceTimersByTime(wait - 1);
        await drainOnce({ run });
        expect(ran.at(-1)).not.toBe(`t#${String(attempt)}`);
        vi.advanceTimersByTime(1);
        fs.appendFileSync(
          fx.eventQueuePath,
          line(entry(`next${String(attempt)}`, undefined, 'true')),
        );
        await drainOnce({ run });
        expect(ran.slice(-2)).toEqual([
          `t#${String(attempt)}`,
          `next${String(attempt)}`,
        ]);
      }
      expect(waiting()).toEqual([]);
    },
  );

  it(
    'keeps its retries across a restart, and skips a damaged line or one with no attempt or one out of range',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'Retries that were waiting are forgotten when the server restarts.',
      },
    },
    async () => {
      let { drainOnce } = await load();
      fs.writeFileSync(fx.eventQueuePath, line(entry('t', 'ann@example.com')));
      await drainOnce({ run: runner(new Set(['t'])).run });
      fs.appendFileSync(retryFile(), '{"torn": \n');
      fs.appendFileSync(
        retryFile(),
        line({
          ...entry('x', 'ann@example.com'),
          notBefore: '2026-01-01T00:00:00.000Z',
        }),
      );
      for (const attempt of [0, 4])
        fs.appendFileSync(
          retryFile(),
          line({
            ...entry(`a${String(attempt)}`, 'ann@example.com'),
            attempt,
            notBefore: '2026-01-01T00:00:00.000Z',
          }),
        );
      ({ drainOnce } = await load());
      vi.advanceTimersByTime(30_000);
      const { ran, run } = runner(new Set());
      await drainOnce({ run });
      expect(ran).toEqual(['t#1']);
      expect(waiting()).toEqual([]);
    },
  );
});

describe('other events', () => {
  it(
    'runs a failed webhook command once',
    {
      meta: {
        harm: 'unwanted-run',
        catches:
          'A webhook whose command failed halfway runs again, up to four times.',
      },
    },
    async () => {
      const { drainOnce } = await load();
      fs.writeFileSync(fx.eventQueuePath, line(entry('hook')));
      const { ran, run } = runner(new Set(['hook']));
      await drainOnce({ run });
      expect(waiting()).toEqual([]);
      expect(ran).toEqual(['hook']);
    },
  );
});

describe('the command runner', () => {
  it(
    'never retries a command that succeeds',
    {
      meta: {
        harm: 'unwanted-run',
        catches: 'A command that worked is run again.',
      },
    },
    async () => {
      const { drainOnce } = await load();
      fs.writeFileSync(
        fx.eventQueuePath,
        line(entry('t', 'ann@example.com', 'node -e ""')),
      );
      await drainOnce();
      expect(waiting()).toEqual([]);
    },
  );
});
