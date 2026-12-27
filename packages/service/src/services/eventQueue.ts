/**
 * The durable event queue file, and `appendEvent` (operation and incident entries, written to the event log): appends (with append hygiene), the in-process queue mutex (the receiver appends under it; the processor takes it only to rotate), and the queue entry check.
 *
 * @packageDocumentation
 */

import { getConfig } from '../config/index.js';
import type { QueuedTranscript, QueueEntry } from '../config/types.js';
import { nowIso } from '../util/formatters.js';
import { appendJsonlLine } from '../util/jsonl.js';
import { withFileLock } from '../util/lockManager.js';
import { appendLogEntry } from './eventLog.js';

/** An entry `appendEvent` writes: a `kind` and that kind's fields. */
export type KindEntry = { kind: string } & Record<string, unknown>;

/**
 * Log an operation or incident entry (export errors, key rotations, queue
 * incidents; named by `kind`) to the event log, beside the webhook
 * entries, so `listEvents` shows it and `eventLogPurgeMs` purges it.
 *
 * @param event - The entry, without `ts`.
 */
export function appendEvent(event: KindEntry): void {
  appendLogEntry(event);
}

/**
 * Run `fn` holding the queue mutex (one per queue file, in-process).
 *
 * @param fn - The work.
 * @returns Its result.
 */
export function withQueueLock<T>(fn: () => Promise<T>): Promise<T> {
  return withFileLock(getConfig().eventQueuePath, fn);
}

/**
 * Append a queue entry to the durable queue, under the queue mutex.
 *
 * @param event - Matched event name.
 * @param cmd - Command to run.
 * @param body - Body piped to the command.
 * @param timeoutMs - Command timeout.
 * @param sender - The insider who sent it, on an insider route: the entry
 *   is then marked `insiders`, so a failed command is retried; and a
 *   transcript's session.
 */
export async function enqueue(
  event: string,
  cmd: string,
  body: Record<string, unknown>,
  timeoutMs: number,
  sender?: { insider: string; transcript?: QueuedTranscript },
): Promise<void> {
  const entry: QueueEntry = {
    ts: nowIso(),
    event,
    cmd,
    body,
    timeoutMs,
    ...(sender === undefined ? {} : { insiders: true, ...sender }),
  };
  await withQueueLock(() => {
    appendJsonlLine(getConfig().eventQueuePath, entry);
    return Promise.resolve();
  });
}

/** Whether an entry's `transcript` names a person and a session. */
function isQueuedTranscript(value: unknown): value is QueuedTranscript {
  const { insider, session, project } = (value ?? {}) as Record<
    string,
    unknown
  >;
  return (
    typeof insider === 'string' &&
    typeof session === 'string' &&
    (project === undefined || typeof project === 'string')
  );
}

/**
 * Whether a parsed queue line is a queue entry.
 *
 * @param value - The parsed line.
 * @returns True when it has the entry's fields.
 */
export function isQueueEntry(
  value: Record<string, unknown>,
): value is Record<string, unknown> & QueueEntry {
  return (
    typeof value.event === 'string' &&
    typeof value.cmd === 'string' &&
    value.body !== null &&
    typeof value.body === 'object' &&
    // An object, as POST /event accepts: never an array (Decision 14).
    !Array.isArray(value.body) &&
    typeof value.timeoutMs === 'number' &&
    (value.insiders === undefined || value.insiders === true) &&
    (value.insider === undefined || typeof value.insider === 'string') &&
    (value.transcript === undefined || isQueuedTranscript(value.transcript))
  );
}
