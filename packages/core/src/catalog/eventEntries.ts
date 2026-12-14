/**
 * The event entries of the server catalog: the webhook receiver (`receiveEvent`, any JSON object; Decision 14), the event log (`listEvents`), the webhook URL an admin signs with their own key (`eventLink`, Decision 74) and a record an insider files through the MCP endpoint, sent to the insider routes (`record`, Decision 179). Pure.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

import { recordBodySchema, recordResponseSchema } from './recordSchemas.js';
import { BEARER_ONLY, EVENT_KEY, INSIDER_ONLY, route } from './route.js';

/** `receiveEvent` response. */
export const receiveEventResponseSchema = z.object({
  /** Name of the event that matched, or null (the body is logged). */
  matched: z.string().nullable(),
});

/** `eventLink` body: strict, so share options such as `depth` or `dirs` are refused (400), never ignored. */
export const eventLinkBodySchema = z.strictObject({
  /** Expiry (Unix ms, as a string); omit for a link that doesn't expire. */
  expiry: z
    .string()
    .regex(/^\d+$/, 'expiry must be Unix milliseconds')
    .optional()
    .describe('Expiry (Unix milliseconds); omit for no expiry.'),
});

/** `eventLink` response. */
export const eventLinkResponseSchema = z.object({
  /** Webhook URL (server-relative): `/event?k=…`, plus `exp` when it expires. */
  url: z.string(),
  /** Expiry as given, or null. */
  exp: z.string().nullable(),
});

/** One webhook event log entry. Entries written by other versions keep their fields. */
export const eventLogEntrySchema = z.looseObject({
  /** When it was logged (ISO). */
  ts: z.string(),
  /** Matched event name, or null for an unmatched body. */
  event: z.string().nullable(),
  /** Whether the body matched an event. */
  matched: z.boolean(),
  /** Exit code of the event command; null when it was killed by a signal. */
  exitCode: z.number().nullable().optional(),
  /** True when the command timed out (it and its process tree were killed). */
  timedOut: z.boolean().optional(),
  /** Command duration. */
  durationMs: z.number().optional(),
  /** The insider who sent it, on an insider route's entry (never its body). */
  insider: z.string().optional(),
  /** The retry this run was, on an insider route (1 to 3). */
  attempt: z.number().optional(),
  /** True when an insider route's last retry failed too: the event is given up. */
  failed: z.boolean().optional(),
  /** Unmatched body as JSON, capped at 256 KiB. */
  bodyPreview: z.string().optional(),
  /** True when `bodyPreview` was cut at the cap. */
  truncated: z.boolean().optional(),
  /** UTF-8 byte length of the full body, when truncated. */
  originalBytes: z.number().optional(),
});

/**
 * One operation or incident entry of the event log (3.17): a key rotation,
 * an MCP key, a session revocation, a download link, a file operation, an
 * export error or a queue incident, named by `kind`, with that kind's own
 * fields (the acting identity among them).
 */
export const operationLogEntrySchema = z.looseObject({
  /** When it was logged (ISO). */
  ts: z.string(),
  /** What happened, e.g. `insider_key_rotated`, `path_deleted`, `queue_parse_error`. */
  kind: z.string(),
});

/** One operation or incident entry of the event log. */
export type OperationLogEntry = z.infer<typeof operationLogEntrySchema>;

/** The event entries. */
export const EVENT_ENTRIES = [
  {
    ...route('receiveEvent', 'POST', '/event'),
    body: z.looseObject({}),
    response: receiveEventResponseSchema,
    auth: EVENT_KEY,
    kind: 'write',
  },
  {
    ...route('listEvents', 'GET', '/api/events'),
    query: z.object({
      // A string, as today: a value that isn't a number gives the default.
      limit: z
        .string()
        .optional()
        .describe('Entries to return (default 20, at most 100).'),
    }),
    response: z.array(z.union([eventLogEntrySchema, operationLogEntrySchema])),
    auth: INSIDER_ONLY,
    kind: 'read',
  },
  {
    ...route('eventLink', 'POST', '/api/event-link'),
    body: eventLinkBodySchema,
    response: eventLinkResponseSchema,
    auth: INSIDER_ONLY,
    kind: 'read',
  },
  {
    ...route('record', 'POST', '/api/record'),
    body: recordBodySchema,
    response: recordResponseSchema,
    auth: BEARER_ONLY,
    kind: 'write',
  },
] as const;
