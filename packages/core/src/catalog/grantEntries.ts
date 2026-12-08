/**
 * The grant entries of the server catalog (`grants`, `grantRevoke`; spec 3.19 §8.1, Decision 144): list and revoke the calling insider's OAuth grants (Connected apps). Browser sessions only (`SESSION_ONLY`), and always registered: with the authorization server off, `grants` answers `[]` and `grantRevoke` 404. Pure.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

import { grantIdSchema, grantSummarySchema } from './grantSchemas.js';
import { route, SESSION_ONLY } from './route.js';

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
    response: z.array(grantSummarySchema),
    auth: SESSION_ONLY,
    kind: 'read',
  },
  {
    ...route('grantRevoke', 'DELETE', '/api/grants/:id'),
    params: grantRevokeParamsSchema,
    response: grantRevokeResponseSchema,
    auth: SESSION_ONLY,
    kind: 'destructive',
  },
] as const;
