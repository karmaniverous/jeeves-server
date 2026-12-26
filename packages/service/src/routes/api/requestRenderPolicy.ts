/**
 * The PlantUML {@link RenderPolicy} of a request (T11 owner decision 2026-12-01): restricted when an MCP key or a grant is calling, whatever its scopes, or when the exporter's browser renders a page for one (`RESTRICTED_RENDER_HEADER`, Decision 231) (Decision 80: PlantUML reads an include itself and knows no scopes, so a scoped caller or a read-only app could otherwise read any file the server can), unrestricted for every other caller, as before 3.17. A document an MCP key writes still renders unrestricted for a person who opens it: the GHSA-hchf limitation the owner accepted. Reads the request only.
 *
 * @packageDocumentation
 */

import type { FastifyRequest } from 'fastify';

import { isMcpIdentity } from '../../auth/mcpIdentity.js';
import {
  NARROWEST_RENDER_POLICY,
  type RenderPolicy,
  RESTRICTED_RENDER_HEADER,
} from '../../services/renderPolicy.js';

/**
 * The render policy of a request.
 *
 * @param request - The request, after the access hook.
 * @returns Its policy.
 */
export const renderPolicyOf = (request: FastifyRequest): RenderPolicy =>
  isMcpIdentity(request.access?.identity) ||
  request.headers[RESTRICTED_RENDER_HEADER] !== undefined
    ? NARROWEST_RENDER_POLICY
    : 'unrestricted';
