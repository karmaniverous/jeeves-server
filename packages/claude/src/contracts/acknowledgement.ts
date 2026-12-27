/**
 * `/event`'s answer, `200 { matched }` (with a pass also `sharing`, and at times a new `pass`), and the route names the drain registers: a transcript hook advances its offset only on `matched: "claude-transcript"`.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

import { passSchema } from './pass.js';
import { sharingStateSchema } from './sharing.js';

/** The drain's routes, as jeeves-scripts-core ships them. */
export const DRAIN_ROUTES = {
  /**
   * Takes transcript chunks. Only this route's answer moves a hook's `acked`
   * offset on.
   */
  transcript: 'claude-transcript',
  /** Takes records from `server_record`. */
  record: 'claude-record',
} as const;

/**
 * `/event`'s answer: the route that matched, or null. Not strict: a server
 * newer than the plugin may say more.
 */
export const eventAnswerSchema = z
  .object({
    /**
     * The route that took the event; null when none did, so nothing will file
     * it. One exception is a chunk sent with a key, under `sharing`.
     */
    matched: z.string().min(1).nullable(),
    /**
     * Only with a pass: where the session stands now. At anything but `on`
     * nothing was stored, and the hooks send no more text until it is `on`
     * again. With a key the answer never has it. There, a chunk that sharing
     * keeps from being stored is answered like a stored one, since plugins
     * before 3.23.0 would count anything else as a failure and send it again.
     */
    sharing: sharingStateSchema.optional(),
    /** Only with a pass older than a day: the one to send with from now on. */
    pass: passSchema.optional(),
  })
  .refine(
    ({ matched, sharing }) =>
      sharing === undefined || sharing === 'on' || matched === null,
    { error: 'nothing is stored unless sharing is on', path: ['matched'] },
  );

/** `/event`'s answer. */
export type EventAnswer = z.infer<typeof eventAnswerSchema>;

/**
 * Whether an answer acknowledges a transcript chunk. Anything else, `null`
 * included, is a failure (Claude plugin spec Decision 34).
 *
 * @param answer - The parsed answer.
 * @returns True only for the transcript route.
 */
export const isTranscriptAck = (answer: EventAnswer): boolean =>
  answer.matched === DRAIN_ROUTES.transcript;
