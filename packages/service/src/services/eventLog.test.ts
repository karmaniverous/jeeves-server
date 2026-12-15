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

import type * as ReplaceFile from '../util/replaceFile.js';

const config = vi.hoisted(() => ({
  eventLogPath: '',
  eventLogPurgeMs: 86_400_000,
}));
vi.mock('../config/index.js', () => ({ getConfig: () => config }));

const atomic = vi.hoisted(() => ({ writes: 0 }));
vi.mock('../util/replaceFile.js', async (importOriginal) => {
  const real = await importOriginal<typeof ReplaceFile>();
  return {
    ...real,
    replaceFileSync: (...args: Parameters<typeof real.replaceFileSync>) => {
      atomic.writes++;
      real.replaceFileSync(...args);
    },
  };
});

const { getRecentEvents, logEvent, newestInsiderRun, PURGE_INTERVAL_MS } =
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

describe('newestInsiderRun', () => {
  const ANN = 'ann@example.com';
  const BOB = 'bob@example.com';
  const line = (ts: number, extra: Record<string, unknown>) =>
    JSON.stringify({ ts: new Date(ts).toISOString(), matched: true, ...extra });

  it("builds from the file: each insider's newest matched run per route", () => {
    fs.writeFileSync(
      config.eventLogPath,
      [
        line(now - 4, { event: 't', insider: ANN, exitCode: 0 }),
        line(now - 3, { event: 't', insider: ANN, exitCode: 1 }),
        line(now - 2, { event: 't', insider: BOB }),
        line(now - 1, { event: 'r', insider: ANN }),
        line(now, { event: 't', insider: ANN, matched: false }),
        line(now, { event: 't' }),
        JSON.stringify({ ts: new Date(now).toISOString(), kind: 'x' }),
        '',
      ].join('\n'),
    );
    expect(newestInsiderRun('t', ANN)).toMatchObject({ exitCode: 1 });
    expect(newestInsiderRun('t', BOB)?.ts).toBe(
      new Date(now - 2).toISOString(),
    );
    expect(newestInsiderRun('r', BOB)).toBeUndefined();
  });

  it('keeps current with each logged run, without reading the file again', () => {
    expect(newestInsiderRun('t', ANN)).toBeUndefined();
    logEvent({ event: 't', matched: true, insider: ANN, exitCode: 0 });
    // A line no append wrote is not seen: the index answers.
    fs.appendFileSync(
      config.eventLogPath,
      `${line(now, { event: 't', insider: BOB })}\n`,
    );
    expect(newestInsiderRun('t', ANN)).toMatchObject({ exitCode: 0 });
    expect(newestInsiderRun('t', BOB)).toBeUndefined();
  });

  it('is rebuilt after a purge drops old entries', () => {
    const old = now - 2 * config.eventLogPurgeMs;
    fs.writeFileSync(
      config.eventLogPath,
      `${line(old, { event: 't', insider: ANN })}\n`,
    );
    expect(newestInsiderRun('t', ANN)).toBeDefined();
    logEvent({ event: 'a', matched: true });
    expect(newestInsiderRun('t', ANN)).toBeUndefined();
  });

  it('is rebuilt when the configured log path changes', () => {
    logEvent({ event: 't', matched: true, insider: ANN, exitCode: 0 });
    expect(newestInsiderRun('t', ANN)).toBeDefined();
    const first = config.eventLogPath;
    config.eventLogPath = path.join(dir, 'other.jsonl');
    expect(newestInsiderRun('t', ANN)).toBeUndefined();
    // Written meanwhile by something other than this log's appends.
    fs.appendFileSync(first, `${line(now, { event: 't', insider: BOB })}\n`);
    config.eventLogPath = first;
    expect(newestInsiderRun('t', BOB)).toBeDefined();
  });
});
