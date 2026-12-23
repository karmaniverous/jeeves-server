/**
 * The session entry of the server catalog (`revokeSessions`, Decision 36; next-sessions.md): end every session of the calling insider, or of every insider, and rotate the matching MCP keys. Pure.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

import { access, route, SESSION_ONLY } from './route.js';

/** Whose sessions `revokeSessions` ends. */
export const revokeSessionsTargetSchema = z
  .enum(['self', 'all'])
  .describe(
    "self: the calling insider's sessions and MCP key; all: every insider's sessions and every existing MCP key (unscoped insiders only).",
  );

/** `revokeSessions` body. */
export const revokeSessionsBodySchema = z.object({
  /** Whose sessions end. */
  target: revokeSessionsTargetSchema,
  /**
   * Typed confirmation for `all`: the host name of the public URL of the
   * instance. Ignored for `self`.
   */
  confirmHost: z
    .string()
    .optional()
    .describe(
      'Required for target all: the host name of the public URL of this instance, typed by the user as confirmation.',
    ),
});

/** `revokeSessions` response. */
export const revokeSessionsResponseSchema = z.object({
  /** Whose sessions ended. */
  target: revokeSessionsTargetSchema,
  /** The cut-off written (ISO): sessions issued before it are refused. */
  revokedAt: z
    .string()
    .describe(
      'The cut-off written (ISO time): sessions issued before it are refused.',
    ),
});

/** The session entries. */
export const SESSION_ENTRIES = [
  {
    ...route('revokeSessions', 'POST', '/api/revoke-sessions'),
    /** Whose sessions to end, and for everyone's, the typed host name. */
    body: revokeSessionsBodySchema,
    /**
     * Whose sessions ended, and the time before which any session is refused.
     */
    response: revokeSessionsResponseSchema,
    ...access(SESSION_ONLY, 'destructive'),
  },
] as const;
