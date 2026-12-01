/**
 * The PlantUML {@link RenderPolicy} of a request (T11 owner decision 2026-12-01): restricted when an MCP key is calling (Decision 71: no MCP caller, a prompt-injected model included, can include the server's config or any local file through a diagram), unrestricted for every other caller, as before 3.17. Reads the request only.
 *
 * @packageDocumentation
 */

import type { FastifyRequest } from 'fastify';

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
  request.access?.identity?.kind === 'mcpKey'
    ? NARROWEST_RENDER_POLICY
    : 'unrestricted';
