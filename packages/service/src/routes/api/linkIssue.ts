/**
 * What issuing a link to a file needs, for `downloadLink` and `uploadLink` (Decisions 47, 97): an issuer that may (a grant may not yet: its links must end with it, spec 3.19 §5.4), an origin the link works from outside the server, and its expiry. Reads config.
 *
 * @packageDocumentation
 */

import type { FastifyRequest } from 'fastify';

import { Forbidden, NotConfigured } from '../../api/errors.js';
import { getConfig } from '../../config/index.js';
import { getLinkOrigin } from '../../util/publicOrigin.js';

/** Message of `SERVER_FORBIDDEN` for a grant asking for a link. */
export const GRANT_LINK_ERROR = 'An app connected through OAuth may not issue';

/** One minute, in milliseconds. */
const MINUTE_MS = 60_000;

/**
 * Refuse a caller that may not issue links: a grant, until its links are
 * bound to it so they end with it (spec 3.19 §5.4, row S2).
 *
 * @param request - The request, its identity resolved.
 * @param link - What is issued, for the message (`a download link`).
 * @throws `SERVER_FORBIDDEN` (403) for a grant.
 */
export function requireLinkIssuer(request: FastifyRequest, link: string): void {
  if (request.access?.identity?.kind === 'grant')
    throw new Forbidden(`${GRANT_LINK_ERROR} ${link}`);
}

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
