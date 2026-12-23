/**
 * The grant entries of the server catalog (`grants`, `grantRevoke`; spec 3.19 §8.1, Decision 144): list and revoke the calling insider's OAuth grants (Connected apps). Browser sessions only (`SESSION_ONLY`), and always registered: with the authorization server off, `grants` answers `[]` and `grantRevoke` 404. Pure.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

import { grantIdSchema, grantSummarySchema } from './grantSchemas.js';
import { access, route, SESSION_ONLY } from './route.js';

/** `grantRevoke` params. */
export const grantRevokeParamsSchema = z.object({
  /** The grant to revoke. */
  id: z.string().describe('The id of the grant to revoke.'),
});

/** `grantRevoke` response. */
export const grantRevokeResponseSchema = z.object({
  /** The grant revoked. */
  id: grantIdSchema,
});

/** The grant entries. */
export const GRANT_ENTRIES = [
  {
    ...route('grants', 'GET', '/api/grants'),
    /**
     * Every grant that still counts. Empty when there is none, or when the
     * authorization server is off.
     */
    response: z.array(grantSummarySchema),
    ...access(SESSION_ONLY, 'read'),
  },
  {
    ...route('grantRevoke', 'DELETE', '/api/grants/:id'),
    /** Which grant. */
    params: grantRevokeParamsSchema,
    /** The grant that ended, with its tokens. */
    response: grantRevokeResponseSchema,
    ...access(SESSION_ONLY, 'destructive'),
  },
] as const;
