/**
 * What issuing a link to a file needs, for `downloadLink` and `uploadLink` (Decisions 47, 97): an origin the link works from outside the server, and its expiry. Reads config.
 *
 * @packageDocumentation
 */

import type { FastifyRequest } from 'fastify';

import { NotConfigured } from '../../api/errors.js';
import { getConfig } from '../../config/index.js';
import { getLinkOrigin } from '../../util/publicOrigin.js';

/** One minute, in milliseconds. */
const MINUTE_MS = 60_000;

/**
 * The origin a link to hand out starts with.
 *
 * @param request - The request, its identity resolved.
 * @param link - What is issued, for the message (`a download link`).
 * @returns The origin.
 * @throws `SERVER_NOT_CONFIGURED` (501) when none is known.
 */
export function requireLinkOrigin(
  request: FastifyRequest,
  link: string,
): string {
  const origin = getLinkOrigin(getConfig(), request);
  if (!origin)
    throw new NotConfigured(
      `No public origin is known (set publicUrl), so ${link} would not work outside the server`,
    );
  return origin;
}

/**
 * A link's expiry, some minutes from now.
 *
 * @param minutes - Its lifetime.
 * @returns Unix milliseconds, as a string.
 */
export const expiryAfter = (minutes: number): string =>
  String(Date.now() + minutes * MINUTE_MS);
