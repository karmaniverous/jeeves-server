/**
 * `transcriptFacts`: the insider's folder under `claude.transcriptRoot`, and their newest `claude-transcript` run from the event log, with whether it failed; other insiders, other routes, unmatched bodies and operation entries never count.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { LogEntry } from '../eventLog.js';
import { transcriptFacts } from './transcripts.js';

const log = vi.hoisted(() => ({ entries: [] as LogEntry[] }));
vi.mock('../eventLog.js', () => ({
  // Newest first, as the real one.
  getRecentEvents: () => [...log.entries].reverse(),
}));

const ANN = 'ann@example.com';
const run = (ts: string, extra: Partial<LogEntry> = {}): LogEntry => ({
  ts,
  event: 'claude-transcript',
  matched: true,
  insider: ANN,
  exitCode: 0,
  ...extra,
});

beforeEach(() => {
  log.entries = [];
});

describe('transcriptFacts', () => {
  it.each([
    [undefined, null],
    ['j/domains/claude', `j/domains/claude/${ANN}/`],
    ['/j/domains/claude/', `/j/domains/claude/${ANN}/`],
  ])('names the folder under root %s', (root, folder) => {
    expect(transcriptFacts(ANN, root)).toEqual({
      folder,
      lastAt: null,
      lastFailed: false,
    });
  });

  it("takes the insider's newest transcript run, skipping everything else", () => {
    log.entries = [
      run('2026-12-14T01:00:00.000Z'),
      run('2026-12-14T02:00:00.000Z'),
      run('2026-12-14T03:00:00.000Z', { insider: 'bob@example.com' }),
      run('2026-12-14T04:00:00.000Z', { event: 'claude-record' }),
      run('2026-12-14T05:00:00.000Z', { event: null, matched: false }),
      run('2026-12-14T05:30:00.000Z', { matched: false }),
      { ts: '2026-12-14T06:00:00.000Z', kind: 'path_deleted' },
    ];
    expect(transcriptFacts(ANN, undefined)).toEqual({
      folder: null,
      lastAt: '2026-12-14T02:00:00.000Z',
      lastFailed: false,
    });
  });

  it.each([
    [{ exitCode: 1 }, true],
    [{ exitCode: null }, true],
    [{ timedOut: true }, true],
    [{ failed: true as const, exitCode: undefined }, true],
    [{ exitCode: undefined }, false],
    [{ exitCode: 0 }, false],
  ])('says whether that run failed (%o)', (extra, failed) => {
    log.entries = [run('2026-12-14T01:00:00.000Z', extra)];
    expect(transcriptFacts(ANN, undefined).lastFailed).toBe(failed);
  });
});
