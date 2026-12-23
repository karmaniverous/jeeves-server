// @vitest-environment node
/**
 * Retries on insider routes (Decision 175): a failed insider entry waits in
 * `<queue>.retry.jsonl` while its batch settles at once; it is retried after
 * 30 seconds, 2 minutes and 10 minutes, each iteration running the due
 * retries first, then given up and logged as failed. A webhook entry is
 * never retried, and the file survives a restart.
 */

import fs from 'node:fs';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { QueueEntry } from '../config/types.js';
import {
  makeQueueFixture,
  type QueueFixture,
} from '../testing/queueFixture.js';
import type * as EventLog from './eventLog.js';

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

/** The event log module, for a partial mock. */
type EventLogModule = typeof EventLog;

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
const line = (e: QueueEntry) => `${JSON.stringify(e)}\n`;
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
  it('parks a failed insider entry and settles its batch at once', async () => {
    const { drainOnce } = await load();
    fs.writeFileSync(
      fx.eventQueuePath,
      line(entry('t', 'ann@example.com')) + line(entry('w')),
    );
    const { ran, run } = runner(new Set(['t', 'w']));
    await drainOnce({ run });
    expect(ran).toEqual(['t', 'w']);
    // The webhook entry is never retried.
    expect(waiting()).toEqual([
      expect.objectContaining({
        event: 't',
        insiders: true,
        insider: 'ann@example.com',
        attempt: 1,
        notBefore: new Date(T0 + 30_000).toISOString(),
      }),
    ]);
    expect(await drainOnce({ run })).toBe(false);
  });

  it('retries after 30 s, 2 min and 10 min, due retries first, then gives up', async () => {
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
  });

  it('drops a retry that succeeds, and keeps those not yet due', async () => {
    const { drainOnce } = await load();
    fs.writeFileSync(fx.eventQueuePath, line(entry('a', 'ann@example.com')));
    const failing = new Set(['a', 'b']);
    const { run } = runner(failing);
    await drainOnce({ run });
    vi.advanceTimersByTime(20_000);
    fs.appendFileSync(fx.eventQueuePath, line(entry('b', 'bob@example.com')));
    await drainOnce({ run });
    failing.clear();
    vi.advanceTimersByTime(10_000);
    await drainOnce({ run });
    expect(waiting().map((r) => r.event)).toEqual(['b']);
  });

  it('keeps its retries across a restart, and skips a damaged line or one with no attempt or one out of range', async () => {
    let { drainOnce } = await load();
    fs.writeFileSync(fx.eventQueuePath, line(entry('t', 'ann@example.com')));
    await drainOnce({ run: runner(new Set(['t'])).run });
    fs.appendFileSync(retryFile(), '{"torn": \n');
    fs.appendFileSync(
      retryFile(),
      line({
        ...entry('x', 'ann@example.com'),
        notBefore: '2026-01-01T00:00:00.000Z',
      } as QueueEntry),
    );
    for (const attempt of [0, 4])
      fs.appendFileSync(
        retryFile(),
        line({
          ...entry(`a${String(attempt)}`, 'ann@example.com'),
          attempt,
          notBefore: '2026-01-01T00:00:00.000Z',
        } as QueueEntry),
      );
    ({ drainOnce } = await load());
    vi.advanceTimersByTime(30_000);
    const { ran, run } = runner(new Set());
    await drainOnce({ run });
    expect(ran).toEqual(['t#1']);
    expect(waiting()).toEqual([]);
  });
});

describe('the command runner', () => {
  it('logs each retry with its attempt, the insider, and the last one as failed', async () => {
    const { drainOnce, getRecentEvents } = await load();
    fs.writeFileSync(fx.eventQueuePath, line(entry('t', 'ann@example.com')));
    await drainOnce();
    for (const wait of [30_000, 120_000, 600_000]) {
      vi.advanceTimersByTime(wait);
      await drainOnce();
    }
    const logged = getRecentEvents(10).reverse();
    expect(
      logged.map((e) => ['attempt' in e ? e.attempt : 0, 'failed' in e]),
    ).toEqual([
      [0, false],
      [1, false],
      [2, false],
      [3, true],
    ]);
    expect(
      logged.every((e) => 'insider' in e && e.insider === 'ann@example.com'),
    ).toBe(true);
    expect(logged[0]).toMatchObject({ event: 't', matched: true, exitCode: 3 });
    expect(waiting()).toEqual([]);
  });

  it('retries a command that timed out, even one that exited 0', async () => {
    vi.doMock('./eventCommand.js', () => ({
      runEventCommand: () =>
        Promise.resolve({ exitCode: 0, durationMs: 300, timedOut: true }),
    }));
    try {
      const { drainOnce } = await load();
      fs.writeFileSync(fx.eventQueuePath, line(entry('t', 'ann@example.com')));
      await drainOnce();
    } finally {
      vi.doUnmock('./eventCommand.js');
    }
    expect(waiting().map((r) => r.attempt)).toEqual([1]);
  });

  it('logs the last retry as failed when the runner throws, and drops it', async () => {
    vi.doMock('./eventCommand.js', () => ({
      runEventCommand: () => Promise.reject(new Error('spawn failed')),
    }));
    try {
      const { drainOnce, getRecentEvents } = await load();
      fs.writeFileSync(
        retryFile(),
        line({
          ...entry('t', 'ann@example.com'),
          attempt: 3,
          notBefore: new Date(T0).toISOString(),
        } as QueueEntry),
      );
      await drainOnce();
      expect(getRecentEvents(10)).toEqual([
        expect.objectContaining({
          event: 't',
          insider: 'ann@example.com',
          attempt: 3,
          failed: true,
        }),
      ]);
    } finally {
      vi.doUnmock('./eventCommand.js');
    }
    expect(waiting()).toEqual([]);
  });

  it('retries by the command alone when the event log cannot be written', async () => {
    vi.doMock('./eventLog.js', async (importOriginal) => ({
      ...(await importOriginal<EventLogModule>()),
      logEvent: () => {
        throw new Error('disk full');
      },
    }));
    try {
      const { drainOnce } = await load();
      const due = (event: string, cmd: string) =>
        line({
          ...entry(event, 'ann@example.com', cmd),
          attempt: 1,
          notBefore: new Date(T0).toISOString(),
        } as QueueEntry);
      fs.writeFileSync(retryFile(), due('ok', 'node -e ""') + due('bad', FAIL));
      await drainOnce();
    } finally {
      vi.doUnmock('./eventLog.js');
    }
    // The one that succeeded is done; the one that failed waits for attempt 2.
    expect(waiting().map((r) => [r.event, r.attempt])).toEqual([['bad', 2]]);
  });

  it('never retries a command that succeeds', async () => {
    const { drainOnce } = await load();
    fs.writeFileSync(
      fx.eventQueuePath,
      line(entry('t', 'ann@example.com', 'node -e ""')),
    );
    await drainOnce();
    expect(waiting()).toEqual([]);
  });
});
