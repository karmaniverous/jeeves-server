/**
 * The PlantUML {@link RenderPolicy} of a request (next-content-safety.md, PlantUML): the policy of the scopes the access hook admitted it with (an identity's, or a share signer's), the narrowest for a caller with neither, and, for the server's own `_internal` key rendering an export page, the policy its `renderPolicy` token was issued for. Reads the request only.
 *
 * @packageDocumentation
 */

import type { FastifyRequest } from 'fastify';

import { INTERNAL_KEY_NAME } from '../../config/types.js';
import {
  NARROWEST_RENDER_POLICY,
  type RenderPolicy,
  renderPolicyOfScopes,
} from '../../services/renderPolicy.js';
import { redeemRenderPolicyToken } from '../../services/renderPolicyTokens.js';

/** The page and `fileContent` query parameter carrying an export's policy token. */
export const RENDER_POLICY_PARAM = 'renderPolicy';

/**
 * The render policy of a request.
 *
 * @param request - The request, after the access hook.
 * @returns Its policy.
 */
export function renderPolicyOf(request: FastifyRequest): RenderPolicy {
  const identity = request.access?.identity;
  if (identity?.kind === 'machineKey' && identity.name === INTERNAL_KEY_NAME) {
    const token = (request.query as Record<string, unknown> | undefined)?.[
      RENDER_POLICY_PARAM
    ];
    // Honoured only from `_internal`: anyone else's token is ignored.
    if (typeof token === 'string') return redeemRenderPolicyToken(token);
  }
  // Neither an identity nor a share credential (the public diagram route).
  if (request.accessMode === undefined) return NARROWEST_RENDER_POLICY;
  return renderPolicyOfScopes(request.scopes ?? []);
}
