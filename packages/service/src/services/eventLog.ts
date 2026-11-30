/**
 * Event logging service: logs all events (matched and unmatched) to a JSONL
 * file. Each event is appended (one line, #294), not a rewrite of the whole
 * log; entries older than `eventLogPurgeMs` are purged at most once per
 * {@link PURGE_INTERVAL_MS}, by an atomic rewrite.
 */

import fs from 'node:fs';

import { getConfig } from '../config/index.js';
import type { EventLogEntry } from '../config/types.js';
import { writeFileAtomic } from '../util/atomicWrite.js';
import { nowIso } from '../util/formatters.js';
import { appendJsonlLine, parseJsonlObjects } from '../util/jsonl.js';

/** Least time between purges of old entries. */
export const PURGE_INTERVAL_MS = 60 * 60 * 1000;

/** When the log was last purged, per log path (Unix ms). */
const lastPurgeAt = new Map<string, number>();

/**
 * Parse the JSONL file line by line; a malformed line (torn by a full disk
 * or a crash) is skipped, so it can't break a reader or the next write.
 */
function parseJsonl(filePath: string): EventLogEntry[] {
  if (!fs.existsSync(filePath)) return [];

  const content = fs.readFileSync(filePath, 'utf8');
  return parseJsonlObjects(content, filePath).entries.filter(
    (entry): entry is Record<string, unknown> & EventLogEntry =>
      typeof entry.ts === 'string',
  );
}

/**
 * Rewrite the log without entries older than the retention period,
 * atomically (temp file + rename), so a failed write leaves it intact.
 */
function purgeOldEntries(filePath: string, retentionMs: number): void {
  const cutoff = new Date(Date.now() - retentionMs);
  const entries = parseJsonl(filePath);
  const kept = entries.filter((entry) => new Date(entry.ts) >= cutoff);
  if (kept.length === entries.length) return;
  writeFileAtomic(
    filePath,
    kept.map((entry) => JSON.stringify(entry) + '\n').join(''),
  );
}

/**
 * Append an event to the log; purge old entries when the last purge is
 * older than {@link PURGE_INTERVAL_MS}. The log's folder is created when
 * missing; a torn last line (a crash mid-write) is closed first, so the new
 * entry stays readable.
 */
export function logEvent(entry: Omit<EventLogEntry, 'ts'>): void {
  const { eventLogPath, eventLogPurgeMs } = getConfig();

  appendJsonlLine(eventLogPath, { ts: nowIso(), ...entry });

  const now = Date.now();
  if (now - (lastPurgeAt.get(eventLogPath) ?? 0) >= PURGE_INTERVAL_MS) {
    lastPurgeAt.set(eventLogPath, now);
    purgeOldEntries(eventLogPath, eventLogPurgeMs);
  }
}

/**
 * Get the most recent N event log entries (newest first).
 */
export function getRecentEvents(limit: number): EventLogEntry[] {
  const { eventLogPath } = getConfig();
  const entries = parseJsonl(eventLogPath);
  return entries.slice(-limit).reverse();
}
