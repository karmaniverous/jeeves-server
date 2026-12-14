/**
 * `/event`'s answer, `200 { matched }`, and the route names the drain registers: a transcript hook advances its offset only on `matched: "claude-transcript"`.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

/** The drain's routes, as jeeves-scripts-core ships them. */
export const DRAIN_ROUTES = {
  transcript: 'claude-transcript',
  record: 'claude-record',
} as const;

/** `/event`'s answer: the route that matched, or null. */
export const eventAnswerSchema = z.strictObject({
  matched: z.string().min(1).nullable(),
});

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
