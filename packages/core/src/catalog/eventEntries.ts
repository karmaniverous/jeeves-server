/**
 * The event entries of the server catalog: the webhook receiver (`receiveEvent`, any JSON object; Decision 14), the event log (`listEvents`), the webhook URL an admin signs with their own key (`eventLink`, Decision 74) and a record an insider files through the MCP endpoint, sent to the insider routes (`record`, Decision 179). Pure.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

import { recordBodySchema, recordResponseSchema } from './recordSchemas.js';
import {
  access,
  BEARER_ONLY,
  EVENT_KEY,
  INSIDER_ONLY,
  route,
} from './route.js';
import {
  sharingStateSchema,
  transcriptPassResponseSchema,
} from './transcriptSchemas.js';

/** `receiveEvent` response. */
export const receiveEventResponseSchema = z.object({
  /** Name of the event that matched, or null (the body is logged). */
  matched: z.string().nullable(),
  /**
   * Only with a transcript pass: where the session stands. At anything but
   * `on` nothing was stored.
   */
  sharing: sharingStateSchema.optional(),
  /** Only with a pass more than a day old: the one to send with from now on. */
  pass: transcriptPassResponseSchema.optional(),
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
    /**
     * Any JSON object: the configured events' own schemas decide what matches.
     */
    body: z.looseObject({}),
    /**
     * Which event took the body. It answers once the command is queued, not
     * when it has run.
     */
    response: receiveEventResponseSchema,
    ...access(EVENT_KEY, 'write'),
  },
  {
    ...route('listEvents', 'GET', '/api/events'),
    /** How much of the log to read. */
    query: z.object({
      // A string, as today: a value that isn't a number gives the default.
      /** Entries to return: 20 when left out or not a number, 100 at most. */
      limit: z
        .string()
        .optional()
        .describe('Entries to return (default 20, at most 100).'),
    }),
    /**
     * Newest first. An entry with `kind` is the server's own. Any other is an
     * event's: an insider's when it has `insider`, else a webhook's.
     */
    response: z.array(z.union([eventLogEntrySchema, operationLogEntrySchema])),
    ...access(INSIDER_ONLY, 'read'),
  },
  {
    ...route('eventLink', 'POST', '/api/event-link'),
    /** When the URL should stop working, if ever. */
    body: eventLinkBodySchema,
    /** The signed URL. Rotating the signer's key ends it. */
    response: eventLinkResponseSchema,
    ...access(INSIDER_ONLY, 'read'),
  },
  {
    ...route('record', 'POST', '/api/record'),
    /**
     * What was settled, and who files it. The server adds the insider and the
     * time.
     */
    body: recordBodySchema,
    /** The route that took the record, and when the server first saw its id. */
    response: recordResponseSchema,
    ...access(BEARER_ONLY, 'write'),
  },
] as const;
