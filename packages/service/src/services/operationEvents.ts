/**
 * The operation and key events the server logs (Decision 66; next-api.md, Event log): one schema per kind, each with the acting identity (`actor`: an insider's email or a machine key's name, or a `client_id` for a grant event before sign-in; `email` for the 3.16 `insider_key_rotated`), the 3.19 grant events among them, written through {@link appendEvent} to the event log, which stamps the time (`ts`), lists them in `listEvents` and purges them after `eventLogPurgeMs`. An event is checked against its schema before it is written, so a malformed entry never reaches the log.
 *
 * @packageDocumentation
 */

import {
  grantIdSchema,
  permissionSchema,
  resourceIdSchema,
  revokeSessionsTargetSchema,
} from '@karmaniverous/jeeves-server-core';
import { z } from 'zod';

import { appendEvent } from './eventQueue.js';

/** Who acted: an insider's email or a machine key's name. */
const actor = z.string().min(1);

/** A path event's fields: the browse paths and how many entries it touched. */
const pathFields = {
  actor,
  /** Browse paths: the created or deleted path, or source then destination. */
  paths: z.array(z.string().min(1)).min(1),
  /** Files and folders the operation touched. */
  entries: z.number().int().nonnegative(),
};

/**
 * A file write's fields (Decisions 98, 103): what was written, never the
 * content or a diff.
 */
const writeFields = {
  actor,
  /** The file's browse path. */
  path: z.string().min(1),
  /** Bytes written. */
  size: z.number().int().nonnegative(),
  /** The hex SHA-256 of the bytes written. */
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
};

/** Whether the caller asserted `userConfirmed: true` (Decision 44). */
const userConfirmed = z.boolean();

/**
 * Browse paths an operation that stopped part-way left at the source
 * (Decision 55): a folder delete, or a cross-drive move whose destination
 * is complete.
 */
const left = z.array(z.string().min(1)).optional();

/**
 * A grant event's fields (spec 3.19 §6.7): `actor` is the insider, or the
 * `client_id` before anyone has signed in. No token, hash or code.
 */
const grantFields = {
  actor,
  grantId: grantIdSchema,
  clientId: z.string().min(1),
};

/** Why a grant ended (spec 3.19 §6.7). */
export const grantRevokedReasonSchema = z.enum([
  'insider',
  'client',
  'sessions',
  'replaced',
  'reused',
  'idle',
  'insiderRemoved',
]);

/** Why an authorization request was refused (spec 3.19 §6.7). */
const grantRefusedReason = z.enum(['notAllowed', 'metadata', 'redirect']);

/** Every operation and key event, by `kind`. */
const operationEventSchema = z.discriminatedUnion('kind', [
  // 3.16: POST /api/rotate-key.
  z.strictObject({
    kind: z.literal('insider_key_rotated'),
    email: z.string().min(1),
    at: z.string(),
  }),
  z.strictObject({ kind: z.literal('mcp_key_created'), actor }),
  z.strictObject({
    kind: z.literal('mcp_key_rotated'),
    actor,
    /** Whose key, when another insider rotated it (`revokeSessions` all). */
    email: z.string().min(1).optional(),
  }),
  z.strictObject({
    kind: z.literal('insider_sessions_revoked'),
    actor,
    target: revokeSessionsTargetSchema,
  }),
  z.strictObject({
    kind: z.literal('download_link_issued'),
    actor,
    path: z.string().min(1),
    /** The export it downloads; without it, the file as it is. */
    format: z.string().min(1).optional(),
    /** Expiry of the link. */
    exp: z.string().min(1),
  }),
  // 3.18: uploadLink, with what the link does (Decision 97).
  z.strictObject({
    kind: z.literal('upload_link_issued'),
    actor,
    path: z.string().min(1),
    /** Expiry of the link. */
    exp: z.string().min(1),
    mode: z.enum(['create', 'replace']),
  }),
  // 3.18: fileWrite (the browser's undo and redo included) and fileMutate.
  z.strictObject({ kind: z.literal('file_written'), ...writeFields }),
  z.strictObject({ kind: z.literal('file_block_edited'), ...writeFields }),
  // 3.18: fileUpload with replace=1 (Decision 98).
  z.strictObject({ kind: z.literal('file_replaced'), ...writeFields }),
  // 3.18: fileEdit, with how many edits it applied.
  z.strictObject({
    kind: z.literal('file_edited'),
    ...writeFields,
    edits: z.number().int().positive(),
  }),
  z.strictObject({ kind: z.literal('path_created'), ...pathFields }),
  z.strictObject({ kind: z.literal('path_copied'), ...pathFields }),
  z.strictObject({
    kind: z.literal('path_deleted'),
    ...pathFields,
    userConfirmed,
    left,
  }),
  z.strictObject({
    kind: z.literal('path_moved'),
    ...pathFields,
    userConfirmed,
    left,
  }),
  z.strictObject({
    kind: z.literal('path_renamed'),
    ...pathFields,
    userConfirmed,
  }),
  // 3.19: the authorization server's grants (spec §6.7).
  z.strictObject({
    kind: z.literal('grant_issued'),
    ...grantFields,
    resource: resourceIdSchema,
    permission: permissionSchema,
  }),
  z.strictObject({
    kind: z.literal('grant_revoked'),
    ...grantFields,
    reason: grantRevokedReasonSchema,
  }),
  z.strictObject({ kind: z.literal('grant_reused'), ...grantFields }),
  z.strictObject({
    kind: z.literal('grant_refused'),
    actor,
    clientId: z.string().min(1),
    reason: grantRefusedReason,
  }),
]);

/** Why a grant ended. */
export type GrantRevokedReason = z.infer<typeof grantRevokedReasonSchema>;

/** An operation or key event. */
export type OperationEvent = z.infer<typeof operationEventSchema>;

/**
 * Log an operation or key event, checked against its kind's schema.
 *
 * @param event - The event.
 * @throws A `ZodError` when the event doesn't match its kind (nothing is
 *   written).
 */
export function logOperationEvent(event: OperationEvent): void {
  appendEvent(operationEventSchema.parse(event));
}
