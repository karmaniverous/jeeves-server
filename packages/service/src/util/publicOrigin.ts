/**
 * Public origin for absolute URLs the server hands out (magic links,
 * share-for links, OAuth redirect URIs) and for the cookie `secure` flag.
 *
 * The configured top-level `publicUrl` is the source of truth. Request
 * headers (`X-Forwarded-Proto`, `X-Forwarded-Host`, `Host`) are used only
 * when `trustProxyHeaders` is enabled: a client that reaches the server
 * directly can set them to anything.
 *
 * @packageDocumentation
 */

import type { FastifyReply, FastifyRequest } from 'fastify';

import { isMcpIdentity } from '../auth/mcpIdentity.js';
import type { RuntimeConfig } from '../config/types.js';

/** The request fields the origin can be derived from. */
export interface OriginRequest {
  headers: Record<string, string | string[] | undefined>;
  protocol?: string;
  hostname?: string;
}

/**
 * Error for a login request when no public origin can be determined. Config
 * validation already requires `publicUrl` (or `trustProxyHeaders: true`)
 * for email, Google and OAuth login, so this is a defensive guard only.
 */
export const PUBLIC_ORIGIN_CONFIG_ERROR =
  'Server misconfigured: set publicUrl (or trustProxyHeaders behind a proxy that sets X-Forwarded-* headers) to send login links and OAuth redirects.';

/**
 * Answer a browser sign-in request that has no public origin: 500 with the
 * error.
 */
export function sendPublicOriginConfigError(reply: FastifyReply): FastifyReply {
  return reply.code(500).send({ error: PUBLIC_ORIGIN_CONFIG_ERROR });
}

/**
 * The error a JSON route throws when it has no public origin: a plain
 * error, so the caller gets a masked 500 and the operator's hint goes to
 * the log.
 *
 * @returns The error.
 */
export function publicOriginConfigError(): Error {
  return new Error(PUBLIC_ORIGIN_CONFIG_ERROR);
}

/** `url` without trailing slashes. */
export function trimTrailingSlashes(url: string): string {
  return url.replace(/\/+$/u, '');
}

/** Host[:port], IPv4 or bracketed IPv6; nothing else is accepted. */
const HOST_RE =
  /^(?:[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*|\[[0-9A-Fa-f:.]+\])(?::\d{1,5})?$/u;

/** First comma-separated value of a (possibly repeated) header. */
function firstHeader(value: string | string[] | undefined): string | undefined {
  const raw = Array.isArray(value) ? value[0] : value;
  const first = raw?.split(',')[0]?.trim();
  return first === '' ? undefined : first;
}

/**
 * Public base URL without a trailing slash (e.g. `https://docs.example.com`,
 * or `https://example.com/jeeves` when `publicUrl` has a path), or `null`
 * when it can't be determined safely.
 */
export function getPublicOrigin(
  config: Pick<RuntimeConfig, 'publicUrl' | 'trustProxyHeaders'>,
  request: OriginRequest,
): string | null {
  if (config.publicUrl) return trimTrailingSlashes(config.publicUrl);
  if (!config.trustProxyHeaders) return null;

  const proto = (
    firstHeader(request.headers['x-forwarded-proto']) ??
    request.protocol ??
    'http'
  ).toLowerCase();
  const host =
    firstHeader(request.headers['x-forwarded-host']) ??
    firstHeader(request.headers.host) ??
    request.hostname;
  if (proto !== 'http' && proto !== 'https') return null;
  if (!host || !HOST_RE.test(host)) return null;
  return `${proto}://${host}`;
}

/** Whether cookies should be `secure`: the public origin is https. */
export function isSecureOrigin(
  config: Pick<RuntimeConfig, 'publicUrl' | 'trustProxyHeaders'>,
  request: OriginRequest,
): boolean {
  return getPublicOrigin(config, request)?.startsWith('https://') ?? false;
}

/**
 * The origin of a link handed to the caller (`downloadLink`, `fileContent`'s
 * `links[].url`). For an MCP-key or grant identity it is `publicUrl` only, never
 * request headers: a `/mcp` tool call is an inject whose `Host` is
 * `localhost:80`, and the link must work outside the server (T30, #351
 * finding 4). For everyone else, {@link getPublicOrigin}.
 *
 * @param config - Runtime config.
 * @param request - The request, its identity resolved.
 * @returns The origin, or `null` when none is known.
 */
export function getLinkOrigin(
  config: Pick<RuntimeConfig, 'publicUrl' | 'trustProxyHeaders'>,
  request: FastifyRequest,
): string | null {
  if (!isMcpIdentity(request.access?.identity))
    return getPublicOrigin(config, request);
  return config.publicUrl ? trimTrailingSlashes(config.publicUrl) : null;
}
