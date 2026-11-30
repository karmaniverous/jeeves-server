// @vitest-environment node
/**
 * The event log (#294): each event is one appended line, not a rewrite of
 * the log; old entries are purged at most once an hour; a torn last line
 * doesn't swallow the next entry; readers skip malformed lines.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type * as AtomicWrite from '../util/atomicWrite.js';

const config = vi.hoisted(() => ({
  eventLogPath: '',
  eventLogPurgeMs: 86_400_000,
}));
vi.mock('../config/index.js', () => ({ getConfig: () => config }));

const atomic = vi.hoisted(() => ({ writes: 0 }));
vi.mock('../util/atomicWrite.js', async (importOriginal) => {
  const real = await importOriginal<typeof AtomicWrite>();
  return {
    ...real,
    writeFileAtomic: (...args: Parameters<typeof real.writeFileAtomic>) => {
      atomic.writes++;
      real.writeFileAtomic(...args);
    },
  };
});

const { getRecentEvents, logEvent, PURGE_INTERVAL_MS } =
  await import('./eventLog.js');

let dir: string;
let now = 1_800_000_000_000;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'event-log-'));
  // A new path per test, so each starts unpurged.
  config.eventLogPath = path.join(dir, `log-${String(now)}.jsonl`);
  vi.useFakeTimers({ now, toFake: ['Date'] });
  atomic.writes = 0;
});

afterEach(() => {
  vi.useRealTimers();
  fs.rmSync(dir, { recursive: true, force: true });
  now += 10 * PURGE_INTERVAL_MS;
});

const read = () => fs.readFileSync(config.eventLogPath, 'utf8');
const entry = (ts: number, event: string) =>
  JSON.stringify({ ts: new Date(ts).toISOString(), event, matched: true });

describe('logEvent (#294)', () => {
  it('appends one line per event and reads them newest first', () => {
    logEvent({ event: 'a', matched: true });
    logEvent({ event: 'b', matched: false });
    expect(read().split('\n')).toHaveLength(3);
    expect(getRecentEvents(10).map((e) => e.event)).toEqual(['b', 'a']);
    expect(getRecentEvents(1).map((e) => e.event)).toEqual(['b']);
  });

  it('leaves the lines already written as they were', () => {
    const before = `${entry(now, 'kept')}\n`;
    fs.writeFileSync(config.eventLogPath, before);
    logEvent({ event: 'a', matched: true });
    logEvent({ event: 'b', matched: true });
    expect(read().startsWith(before)).toBe(true);
    // The first event purged (nothing to drop, so no rewrite); the second
    // didn't purge at all.
    expect(atomic.writes).toBe(0);
  });

  it('purges old entries, then not again within the interval', () => {
    const old = now - 2 * config.eventLogPurgeMs;
    fs.writeFileSync(config.eventLogPath, `${entry(old, 'old')}\n`);
    logEvent({ event: 'a', matched: true });
    expect(getRecentEvents(10).map((e) => e.event)).toEqual(['a']);
    expect(atomic.writes).toBe(1);

    fs.appendFileSync(config.eventLogPath, `${entry(old, 'old2')}\n`);
    vi.setSystemTime(now + PURGE_INTERVAL_MS - 1);
    logEvent({ event: 'b', matched: true });
    expect(getRecentEvents(10).map((e) => e.event)).toEqual(['b', 'old2', 'a']);

    vi.setSystemTime(now + PURGE_INTERVAL_MS);
    logEvent({ event: 'c', matched: true });
    expect(getRecentEvents(10).map((e) => e.event)).toEqual(['c', 'b', 'a']);
  });

  it('closes a torn last line before appending', () => {
    fs.writeFileSync(config.eventLogPath, `${entry(now, 'x')}\n{"ts":"torn`);
    logEvent({ event: 'a', matched: true });
    expect(getRecentEvents(10).map((e) => e.event)).toEqual(['a', 'x']);
  });

  it('creates the log and its folder on the first event (fresh install)', () => {
    config.eventLogPath = path.join(dir, 'logs', 'nested', 'event-log.jsonl');
    logEvent({ event: 'a', matched: false });
    expect(getRecentEvents(10).map((e) => e.event)).toEqual(['a']);
  });

  it('reads no events from a missing log', () => {
    expect(getRecentEvents(5)).toEqual([]);
  });
});
