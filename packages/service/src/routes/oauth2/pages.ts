/**
 * The authorization server's browser answers (spec 3.19 §5.1 point 2, §6.5): an HTML error page (never a redirect) for a request that can't be trusted to go back to the client, and the redirect back to a validated `redirect_uri` with the answer's parameters and the issuer (`iss`, RFC 9207). Every answer is `Cache-Control: no-store`. Sends Fastify replies.
 *
 * @packageDocumentation
 */

import type { FastifyReply } from 'fastify';

import { renderErrorPage } from '../../auth/errorPage.js';
import { escapeHtml } from '../../auth/pageShell.js';

/**
 * Send an HTML error page.
 *
 * @param reply - The reply.
 * @param status - Its status (400, 403 or 404).
 * @param title - The page's title (plain text).
 * @param message - What happened and what to do (plain text).
 * @returns The sent reply.
 */
export function sendErrorPage(
  reply: FastifyReply,
  status: number,
  title: string,
  message: string,
): FastifyReply {
  return reply
    .code(status)
    .header('cache-control', 'no-store')
    .type('text/html; charset=utf-8')
    .send(renderErrorPage(escapeHtml(title), escapeHtml(message)));
}

/** What every route answers while the authorization server isn't running. */
export const NOT_RUNNING_ERROR =
  'This server does not let apps connect through OAuth';

/** The page for a route of an authorization server that isn't running. */
export const sendNotRunning = (reply: FastifyReply): FastifyReply =>
  sendErrorPage(reply, 404, 'Not found', `${NOT_RUNNING_ERROR}.`);

/**
 * A redirect URI with the answer's parameters added to its query (any it
 * already has are kept).
 *
 * @param redirectUri - The validated redirect URI.
 * @param params - The parameters (undefined ones left out).
 * @returns The URL to redirect to.
 */
export function redirectWith(
  redirectUri: string,
  params: Record<string, string | undefined>,
): string {
  const url = new URL(redirectUri);
  for (const [name, value] of Object.entries(params))
    if (value !== undefined) url.searchParams.append(name, value);
  return url.href;
}

/**
 * Redirect back to the client.
 *
 * @param reply - The reply.
 * @param redirectUri - The validated redirect URI.
 * @param params - The answer's parameters (`iss` included).
 * @returns The sent reply.
 */
export function redirectBack(
  reply: FastifyReply,
  redirectUri: string,
  params: Record<string, string | undefined>,
): FastifyReply {
  return reply
    .header('cache-control', 'no-store')
    .redirect(redirectWith(redirectUri, params), 302);
}
