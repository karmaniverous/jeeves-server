/**
 * The pass a transcript is sent with: the trade of a ticket for one at `POST /api/transcript-pass`, and the header it travels in (server spec 3.23, Design 16). A pass files one session's transcript, and opens nothing else.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

import { isoMillisSchema } from './common.js';

/** Where a ticket is traded, below the instance's `publicUrl`. */
export const PASS_PATH = '/api/transcript-pass';

/**
 * The header a pass travels in. It goes before an `X-Jeeves-Event-Key`, which a
 * cloud environment may still add: a request with a pass that is no longer
 * good is refused, never taken under that key, which can be someone else's.
 */
export const PASS_HEADER = 'X-Jeeves-Transcript-Pass';

/** The body of a trade. */
export const passRequestSchema = z.strictObject({
  /** From `server_sharing`'s answer. */
  ticket: z.string().min(1),
});

/** The body of a trade. */
export type PassRequest = z.infer<typeof passRequestSchema>;

/**
 * A pass: what a trade answers, and what renews it in `/event`'s answer. Not
 * strict: a server newer than the plugin may say more.
 */
export const passSchema = z.object({
  /** The value of {@link PASS_HEADER}. */
  pass: z.string().min(1),
  /** When it stops working, unless something ends it earlier. */
  expiresAt: isoMillisSchema,
});

/** A pass. */
export type Pass = z.infer<typeof passSchema>;
