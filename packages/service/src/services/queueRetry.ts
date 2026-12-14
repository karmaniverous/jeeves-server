/**
 * Retries of failed commands on insider routes (Decision 175): an entry marked `insiders` whose command fails (a non-zero exit or a timeout) waits in `<queue>.retry.jsonl` with its `attempt` and `notBefore`, so its batch settles at once and nothing else waits. It is retried three times, after 30 seconds, 2 minutes and 10 minutes; each drain iteration first runs the retries that are due (so a retry that hangs holds that iteration's batch up to its own timeout, never 12 minutes). The file survives a restart and isn't rotated. Only the drain loop reads and writes it, one iteration at a time, so it takes no lock of its own: a second writer would need the queue lock (Decision 175). Reads and writes the retry file.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';

import type { QueueEntry } from '../config/types.js';
import { appendJsonlLine, parseJsonlObjects } from '../util/jsonl.js';
import { replaceFileSync } from '../util/replaceFile.js';
import { isQueueEntry } from './eventQueue.js';
import { runPool } from './queuePool.js';

/** The waits before each retry, in order: 30 seconds, 2 and 10 minutes. */
export const RETRY_DELAYS_MS = [30_000, 120_000, 600_000] as const;

/** How many times a failed command on an insider route is retried. */
export const MAX_RETRIES = RETRY_DELAYS_MS.length;

/** A failed insider entry waiting for its next attempt. */
export interface RetryEntry extends QueueEntry {
  /** The attempt it waits for: 1 to {@link MAX_RETRIES}. */
  attempt: number;
  /** When it may run (ISO). */
  notBefore: string;
}

/**
 * Runs one entry (`attempt` 0 on its first run) and says whether its
 * command succeeded; never rejects.
 */
export type RunEntry = (
  entry: QueueEntry,
  attempt?: number,
) => Promise<boolean>;

/**
 * The retry file of a queue.
 *
 * @param queuePath - The queue file.
 * @returns `<queue>.retry.jsonl`.
 */
export const retryPathOf = (queuePath: string): string =>
  `${queuePath}.retry.jsonl`;

/** Whether a parsed retry line is a retry entry. */
function isRetryEntry(
  value: Record<string, unknown>,
): value is Record<string, unknown> & RetryEntry {
  return (
    isQueueEntry(value) &&
    Number.isInteger(value.attempt) &&
    (value.attempt as number) >= 1 &&
    (value.attempt as number) <= MAX_RETRIES &&
    typeof value.notBefore === 'string' &&
    !Number.isNaN(Date.parse(value.notBefore))
  );
}

/**
 * The entry's next attempt after `attempt` failed, if it has one.
 *
 * @param entry - The entry.
 * @param attempt - The attempt that failed (0: its first run).
 * @param now - The time now (ms).
 * @returns The retry, or undefined when the retries are spent.
 */
export function nextRetry(
  entry: QueueEntry,
  attempt: number,
  now: number,
): RetryEntry | undefined {
  const delay = RETRY_DELAYS_MS[attempt] as number | undefined;
  if (delay === undefined) return undefined;
  return {
    ...entry,
    insiders: true,
    attempt: attempt + 1,
    notBefore: new Date(now + delay).toISOString(),
  };
}

/**
 * Run an entry and, when it is an insider route's and fails, give its next
 * attempt (the callers write it to the retry file).
 *
 * @param run - The entry runner.
 * @param entry - The entry.
 * @param attempt - The attempt (0: its first run).
 * @returns The next attempt, when it failed and has one.
 */
async function runOnce(
  run: RunEntry,
  entry: QueueEntry,
  attempt: number,
): Promise<RetryEntry | undefined> {
  const succeeded = await run(entry, attempt);
  if (succeeded || entry.insiders !== true) return undefined;
  return nextRetry(entry, attempt, Date.now());
}

/**
 * Run a batch's entries in a pool, putting each failed insider entry in the
 * retry file once the batch has settled.
 *
 * @param queuePath - The queue file.
 * @param entries - The batch's entries.
 * @param concurrency - Most entries in flight.
 * @param run - The entry runner.
 */
export async function runEntries(
  queuePath: string,
  entries: readonly QueueEntry[],
  concurrency: number,
  run: RunEntry,
): Promise<void> {
  const retries: RetryEntry[] = [];
  await runPool(entries, concurrency, async (entry) => {
    const retry = await runOnce(run, entry, 0);
    if (retry) retries.push(retry);
  });
  for (const retry of retries) appendJsonlLine(retryPathOf(queuePath), retry);
}

/** The retry file's entries, split by whether they are due. */
export interface DueRetries {
  /** The ones to run now. */
  due: RetryEntry[];
  /** The ones still waiting. */
  waiting: RetryEntry[];
}

/**
 * The retries that are due, read from the retry file. Synchronous, so an
 * iteration with nothing due waits on nothing before its batch.
 *
 * @param queuePath - The queue file.
 * @param now - The time now (ms).
 * @returns The split, or undefined when nothing is due.
 */
export function dueRetries(
  queuePath: string,
  now: number = Date.now(),
): DueRetries | undefined {
  const retryPath = retryPathOf(queuePath);
  if (!fs.existsSync(retryPath)) return undefined;
  const entries: RetryEntry[] = parseJsonlObjects(
    fs.readFileSync(retryPath, 'utf8'),
    retryPath,
  ).entries.filter(isRetryEntry);
  const due = entries.filter((retry) => Date.parse(retry.notBefore) <= now);
  if (due.length === 0) return undefined;
  return { due, waiting: entries.filter((retry) => !due.includes(retry)) };
}

/**
 * Run the due retries in a pool, then rewrite the retry file with the ones
 * still waiting and the next attempts of those that failed again.
 *
 * @param queuePath - The queue file.
 * @param retries - The split {@link dueRetries} gave.
 * @param concurrency - Most entries in flight.
 * @param run - The entry runner.
 */
export async function runRetries(
  queuePath: string,
  { due, waiting }: DueRetries,
  concurrency: number,
  run: RunEntry,
): Promise<void> {
  const kept = [...waiting];
  await runPool(due, concurrency, async (retry) => {
    const next = await runOnce(run, retry, retry.attempt);
    if (next) kept.push(next);
  });
  replaceFileSync(
    retryPathOf(queuePath),
    kept.map((retry) => `${JSON.stringify(retry)}\n`).join(''),
  );
}
