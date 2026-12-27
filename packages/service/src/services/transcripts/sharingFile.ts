/**
 * The sharing file (server spec 3.23, Designs 5, 6 and 14): `<eventQueuePath>.sharing.json`, beside the queue, holds who keeps Claude transcripts here: a person's own setting and what they were last told, the settings of their projects, and one entry for a session that has a setting, a parent or a question waiting. No text. Held in memory and written whole on each change; every step is synchronous, so two requests can't cross. An unreadable file is an error and never read as empty: that would turn sharing back on for whoever turned it off. Reads and writes that file.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';

import { z } from 'zod';

import type { RuntimeConfig } from '../../config/types.js';
import { errorText } from '../../util/errorText.js';
import { replaceFileSync } from '../../util/replaceFile.js';
import { pruned } from './sharingExpiry.js';

/** On or off. */
const onOff = z.enum(['on', 'off']);

/** A UTC day, `2026-12-27`. */
const day = z.iso.date();

/** The file's shape. */
export const sharingFileSchema = z.strictObject({
  v: z.literal(1),
  people: z.array(
    z.strictObject({
      insider: z.string(),
      /** Their own setting; absent: ask. */
      sharing: z.enum(['on', 'off', 'ask']).optional(),
      /** The state they were last told of. */
      told: z.enum(['on', 'off', 'denied']).optional(),
      /** When they were last told that a network blocks the instance. */
      toldBlockedAt: z.iso.datetime().optional(),
    }),
  ),
  projects: z.array(
    z.strictObject({
      insider: z.string(),
      project: z.string(),
      sharing: onOff,
    }),
  ),
  sessions: z.array(
    z.strictObject({
      insider: z.string(),
      session: z.string(),
      /** Its own setting, or the one kept from its parent (`off`). */
      sharing: onOff.optional(),
      /** The session that started it. */
      parent: z.string().optional(),
      /** The person was asked and hasn't answered. */
      waiting: z.literal(true).optional(),
      /** The day it was last active. */
      day,
    }),
  ),
});

/** What the sharing file holds. */
export type SharingFile = z.infer<typeof sharingFileSchema>;

/** The config the file depends on: where it is, and who is still there. */
export type SharingConfig = Pick<
  RuntimeConfig,
  'eventQueuePath' | 'resolvedInsiders'
>;

/** The sharing file beside a queue. */
export const sharingPathOf = (queuePath: string): string =>
  `${queuePath}.sharing.json`;

/** The UTC day of a time (ms). */
export const dayOf = (now: number): string =>
  new Date(now).toISOString().slice(0, 10);

/** A file as held: its content, and the day it was last pruned. */
interface Held {
  state: SharingFile;
  prunedOn?: string;
}

/** The files held, by path. */
const held = new Map<string, Held>();

/**
 * Read a file.
 *
 * @param file - The file.
 * @returns Its content; nothing set when there is no file.
 * @throws When it can't be read or isn't a sharing file.
 */
function read(file: string): SharingFile {
  let text: string;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT')
      return { v: 1, people: [], projects: [], sessions: [] };
    throw error;
  }
  try {
    return sharingFileSchema.parse(JSON.parse(text));
  } catch (error) {
    throw new Error(
      `The transcript sharing file ${file} is damaged, so no transcript is taken until it is repaired or removed (${errorText(error)})`,
      { cause: error },
    );
  }
}

/**
 * The file's content now, what has run out left out. A day's first use drops
 * it, and the next write saves that.
 *
 * @param config - The queue's path, and the insiders.
 * @param now - The time (ms).
 * @returns The content, not to be changed.
 * @throws When the file is there and can't be read.
 */
export function sharingFile(config: SharingConfig, now: number): SharingFile {
  const file = sharingPathOf(config.eventQueuePath);
  const today = dayOf(now);
  let entry = held.get(file);
  if (!entry) {
    entry = { state: read(file) };
    held.set(file, entry);
  }
  if (entry.prunedOn !== today) {
    const people = new Set(config.resolvedInsiders.map((ri) => ri.email));
    entry.state = pruned(entry.state, people, today);
    entry.prunedOn = today;
  }
  return entry.state;
}

/**
 * Change the file: written only when the change is one, and held only once
 * written.
 *
 * @param config - The queue's path, and the insiders.
 * @param now - The time (ms).
 * @param change - Changes the draft, and gives the result.
 * @returns The change's result.
 * @throws The file system error when it can't be read or written: nothing
 *   has changed then.
 */
export function changeSharingFile<T>(
  config: SharingConfig,
  now: number,
  change: (draft: SharingFile) => T,
): T {
  const state = sharingFile(config, now);
  const draft = structuredClone(state);
  const result = change(draft);
  const text = JSON.stringify(draft);
  if (text === JSON.stringify(state)) return result;
  const file = sharingPathOf(config.eventQueuePath);
  replaceFileSync(file, text);
  held.set(file, { state: draft, prunedOn: dayOf(now) });
  return result;
}

/** Forget every held file (tests: a fresh server reads it again). */
export function forgetSharingFiles(): void {
  held.clear();
}
