/**
 * `record`'s `receivedAt` per `recordId` (Decisions 66, 179, 182): the server's time when it first saw a record id, the same one for a retry within a day. Kept in memory and in `<eventQueuePath>.records.json` beside the queue, so a restart keeps it; an id older than a day is pruned when the file is loaded and on each new id. Synchronous, so two calls can't both stamp one id. Reads and writes that file.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';

import { z } from 'zod';

import { replaceFileSync } from '../util/replaceFile.js';

/** How long a record id keeps its `receivedAt` (ms). */
export const RECORD_ID_TTL_MS = 24 * 60 * 60 * 1000;

/** The file's shape: record id to `receivedAt`. */
const recordIdsSchema = z.record(z.string(), z.iso.datetime({ precision: 3 }));

/** The record-id file beside a queue. */
export const recordIdsPathOf = (queuePath: string): string =>
  `${queuePath}.records.json`;

/** The ids held, per file. */
const stores = new Map<string, Map<string, string>>();

/**
 * The ids in a file, or none when it is missing or unreadable (an id then
 * gets a new `receivedAt`, which files the record again: the lesser harm).
 *
 * @param file - The file.
 * @returns Its ids.
 */
function readIds(file: string): Map<string, string> {
  try {
    const parsed = recordIdsSchema.safeParse(
      JSON.parse(fs.readFileSync(file, 'utf8')),
    );
    return new Map(parsed.success ? Object.entries(parsed.data) : []);
  } catch {
    return new Map();
  }
}

/**
 * Drop the ids older than a day.
 *
 * @param ids - The ids.
 * @param now - The time (ms).
 */
function prune(ids: Map<string, string>, now: number): void {
  for (const [id, receivedAt] of ids)
    if (now - Date.parse(receivedAt) >= RECORD_ID_TTL_MS) ids.delete(id);
}

/**
 * The `receivedAt` of a record id: the one stamped within the last day, or
 * now, stamped and saved.
 *
 * @param queuePath - The event queue the file sits beside.
 * @param recordId - The record id.
 * @param now - The time (ms); default now.
 * @returns When the server first saw the id (ISO, milliseconds).
 * @throws The file system error when the new id can't be saved.
 */
export function receivedAtFor(
  queuePath: string,
  recordId: string,
  now: number = Date.now(),
): string {
  const file = recordIdsPathOf(queuePath);
  let ids = stores.get(file);
  if (!ids) {
    ids = readIds(file);
    prune(ids, now);
    stores.set(file, ids);
  }
  const held = ids.get(recordId);
  if (held !== undefined && now - Date.parse(held) < RECORD_ID_TTL_MS)
    return held;
  prune(ids, now);
  const receivedAt = new Date(now).toISOString();
  ids.set(recordId, receivedAt);
  try {
    replaceFileSync(file, JSON.stringify(Object.fromEntries(ids)));
  } catch (error) {
    // Unsaved, so not held: a retry stamps it again rather than keep a
    // time a restart would lose.
    ids.delete(recordId);
    throw error;
  }
  return receivedAt;
}

/** Forget every held id (tests: a fresh server reads the file again). */
export function forgetRecordIds(): void {
  stores.clear();
}
