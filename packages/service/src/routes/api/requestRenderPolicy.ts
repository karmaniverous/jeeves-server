/**
 * The PlantUML {@link RenderPolicy} of a request (T11 owner decision 2026-12-01): restricted when an MCP key or a grant is calling (Decision 71: no diagram rendered for an MCP caller, a prompt-injected model included, includes the server's config or any local file), unrestricted for every other caller, as before 3.17. A document an MCP key writes still renders unrestricted for a person who opens it: the GHSA-hchf limitation the owner accepted. Reads the request only.
 *
 * @packageDocumentation
 */

import type { FastifyRequest } from 'fastify';

import { isMcpIdentity } from '../../auth/mcpIdentity.js';
import {
  NARROWEST_RENDER_POLICY,
  type RenderPolicy,
} from '../../services/renderPolicy.js';

/**
 * The render policy of a request.
 *
 * @param request - The request, after the access hook.
 * @returns Its policy.
 */
export const renderPolicyOf = (request: FastifyRequest): RenderPolicy =>
  isMcpIdentity(request.access?.identity)
    ? NARROWEST_RENDER_POLICY
    : 'unrestricted';
