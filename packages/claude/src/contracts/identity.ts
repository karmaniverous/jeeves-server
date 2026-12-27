/**
 * The `identity` object jeeves-server writes on the queued event's stdin JSON: the insider, the credential kind, and the client and participant when there are ones. The drain trusts it; the body can't set it.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

import { copiedClientSchema } from './common.js';

/** The queued event's identity (server Decisions 171, 179, 181). */
export const identitySchema = z.strictObject({
  /** The insider's email. */
  insider: z.string().min(1),
  /**
   * The credential: an MCP key (`X-Jeeves-Event-Key`, or an MCP-key bearer) or a
   * grant. For a pass, the one it came from.
   */
  via: z.enum(['mcpKey', 'grant']),
  /** The body's `client`, when it has the shape `{ name, version }`: a claim. */
  client: copiedClientSchema.optional(),
  /**
   * The insider whose email the body's `participant` gives. Never set for a
   * pass.
   */
  participant: z.string().min(1).optional(),
});

/** The queued event's identity. */
export type Identity = z.infer<typeof identitySchema>;
