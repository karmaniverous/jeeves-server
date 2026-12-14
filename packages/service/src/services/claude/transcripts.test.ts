/**
 * `transcriptFacts`: the insider's folder under `claude.transcriptRoot`, and their newest `claude-transcript` run from the event log's index, failed only once its retries are spent.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { EventLogEntry } from '../../config/types.js';
import { transcriptFacts } from './transcripts.js';

const log = vi.hoisted(() => ({
  newest: undefined as EventLogEntry | undefined,
  asked: [] as [string, string][],
}));
vi.mock('../eventLog.js', () => ({
  newestInsiderRun: (event: string, insider: string) => {
    log.asked.push([event, insider]);
    return log.newest;
  },
}));

const ANN = 'ann@example.com';
const TS = '2026-12-14T01:00:00.000Z';
const run = (extra: Partial<EventLogEntry> = {}): EventLogEntry => ({
  ts: TS,
  event: 'claude-transcript',
  matched: true,
  insider: ANN,
  exitCode: 0,
  ...extra,
});

beforeEach(() => {
  log.newest = undefined;
  log.asked = [];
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

  it("asks for the insider's newest transcript run", () => {
    log.newest = run();
    expect(transcriptFacts(ANN, undefined)).toEqual({
      folder: null,
      lastAt: TS,
      lastFailed: false,
    });
    expect(log.asked).toEqual([['claude-transcript', ANN]]);
  });

  it.each([
    [{ failed: true as const, exitCode: 1, attempt: 3 }, true],
    [{ failed: true as const, exitCode: undefined }, true],
    [{ exitCode: 1, attempt: 1 }, false],
    [{ timedOut: true }, false],
    [{ exitCode: 0 }, false],
  ])('fails only once its retries are spent (%o)', (extra, failed) => {
    log.newest = run(extra);
    expect(transcriptFacts(ANN, undefined).lastFailed).toBe(failed);
  });
});
