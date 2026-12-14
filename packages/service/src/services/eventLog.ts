/**
 * The event log (`event-log.jsonl`): webhook bodies and command results
 * (`logEvent`), and since 3.17 the server's operation and incident entries
 * (`appendLogEntry`, named by `kind`), which 3.16 wrote to a separate
 * `webhook-events.jsonl` that nothing read or purged. Each entry is
 * appended (one line, #294), not a rewrite of the whole log; entries older
 * than `eventLogPurgeMs` are purged at most once per
 * {@link PURGE_INTERVAL_MS}, by an atomic rewrite. `listEvents` reads it;
 * `newestInsiderRun` answers from an index of each insider's newest run per
 * route, built from the file once and kept current by appends.
 */

import fs from 'node:fs';

import { getConfig } from '../config/index.js';
import type { EventLogEntry, OperationLogEntry } from '../config/types.js';
import { nowIso } from '../util/formatters.js';
import { appendJsonlLine, parseJsonlObjects } from '../util/jsonl.js';
import { replaceFileSync } from '../util/replaceFile.js';

/** Least time between purges of old entries. */
export const PURGE_INTERVAL_MS = 60 * 60 * 1000;

/** When the log was last purged, per log path (Unix ms). */
const lastPurgeAt = new Map<string, number>();

/**
 * Each insider's newest matched run per route, for the log path it was built
 * from: built from the file on first use (and again when the configured path
 * changes), kept current by {@link logEvent}, dropped by a purge.
 */
let newestRuns: { path: string; runs: Map<string, EventLogEntry> } | undefined;

const runKey = (event: string, insider: string): string =>
  `${event}\n${insider}`;

/** A webhook or command entry, not an operation entry. */
const isRun = (entry: LogEntry): entry is EventLogEntry => 'matched' in entry;

/** Index a matched run that carries its insider. */
function indexRun(index: Map<string, EventLogEntry>, entry: LogEntry): void {
  if (isRun(entry) && entry.matched && entry.event && entry.insider)
    index.set(runKey(entry.event, entry.insider), entry);
}

/**
 * Parse the JSONL file line by line; a malformed line (torn by a full disk
 * or a crash) is skipped, so it can't break a reader or the next write.
 */
function parseJsonl(filePath: string): LogEntry[] {
  if (!fs.existsSync(filePath)) return [];

  const content = fs.readFileSync(filePath, 'utf8');
  return parseJsonlObjects(content, filePath).entries.filter(
    (entry): entry is Record<string, unknown> & LogEntry =>
      typeof entry.ts === 'string',
  );
}

/** An entry of the event log: a webhook entry or an operation entry. */
export type LogEntry = EventLogEntry | OperationLogEntry;

/**
 * Rewrite the log without entries older than the retention period,
 * through the write path (`util/replaceFile.ts`), so a failed write leaves
 * it intact.
 */
function purgeOldEntries(filePath: string, retentionMs: number): void {
  const cutoff = new Date(Date.now() - retentionMs);
  const entries = parseJsonl(filePath);
  const kept = entries.filter((entry) => new Date(entry.ts) >= cutoff);
  if (kept.length === entries.length) return;
  if (newestRuns?.path === filePath) newestRuns = undefined;
  replaceFileSync(
    filePath,
    kept.map((entry) => JSON.stringify(entry) + '\n').join(''),
  );
}

/**
 * Append an entry to the log, stamped `ts`; purge old entries when the
 * last purge is older than {@link PURGE_INTERVAL_MS}. The log's folder is
 * created when missing; a torn last line (a crash mid-write) is closed
 * first, so the new entry stays readable.
 *
 * @param entry - The entry, without `ts`.
 * @returns The `ts` it was stamped with.
 */
export function appendLogEntry(entry: Record<string, unknown>): string {
  const { eventLogPath, eventLogPurgeMs } = getConfig();

  const ts = nowIso();
  appendJsonlLine(eventLogPath, { ts, ...entry });

  const now = Date.now();
  if (now - (lastPurgeAt.get(eventLogPath) ?? 0) >= PURGE_INTERVAL_MS) {
    lastPurgeAt.set(eventLogPath, now);
    purgeOldEntries(eventLogPath, eventLogPurgeMs);
  }
  return ts;
}

/**
 * Log a webhook body or a command result.
 *
 * @param entry - The entry, without `ts`.
 */
export function logEvent(entry: Omit<EventLogEntry, 'ts'>): void {
  const ts = appendLogEntry({ ...entry });
  if (newestRuns?.path === getConfig().eventLogPath)
    indexRun(newestRuns.runs, { ts, ...entry });
}

/**
 * An insider's newest matched run of a route, without reading the log
 * again once its index is built.
 *
 * @param event - The route.
 * @param insider - The insider's email.
 * @returns The entry, or undefined when the log holds none.
 */
export function newestInsiderRun(
  event: string,
  insider: string,
): EventLogEntry | undefined {
  const { eventLogPath } = getConfig();
  if (newestRuns?.path !== eventLogPath) {
    const runs = new Map<string, EventLogEntry>();
    for (const entry of parseJsonl(eventLogPath)) indexRun(runs, entry);
    newestRuns = { path: eventLogPath, runs };
  }
  return newestRuns.runs.get(runKey(event, insider));
}

/**
 * Get the most recent N event log entries (newest first).
 */
export function getRecentEvents(limit: number): LogEntry[] {
  const { eventLogPath } = getConfig();
  const entries = parseJsonl(eventLogPath);
  return entries.slice(-limit).reverse();
}
