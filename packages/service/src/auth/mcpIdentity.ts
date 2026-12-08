/**
 * `isMcpIdentity`: whether an identity acts through `/mcp`'s credentials, an insider's MCP key or a grant's access token (spec 3.19 §5.3). Such an identity always carries the MCP fence, is never an admin, never falls back to a share credential, needs `expectedSha256` to write, and renders diagrams under the narrowest policy. Pure.
 *
 * @packageDocumentation
 */

import type { Identity } from './credentials.js';

/**
 * Whether an identity acts through `/mcp`'s credentials.
 *
 * @param identity - The identity, if any.
 * @returns Whether it is an MCP key or a grant.
 */
export const isMcpIdentity = (identity: Identity | undefined): boolean =>
  identity?.kind === 'mcpKey' || identity?.kind === 'grant';
